import {
  isNetworkError,
  reportRetryOutcome,
  type RetryOutcome,
} from "@/utils/log";

type Fetch = typeof fetch;

const RETRY_DELAYS_MS = [300, 900];
const GATEWAY_ERRORS = new Set([502, 503, 504, 520]);

const waitForRetry = (delay: number, signal?: AbortSignal | null) =>
  new Promise<void>((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", finish);
      resolve();
    };
    const timer = setTimeout(finish, delay);
    signal?.addEventListener("abort", finish, { once: true });
    if (signal?.aborted) finish();
  });

// PostgREST otherwise retries the entire wrapper on 503/520 and network
// errors, multiplying our three attempts into as many as twelve.
export const postgrestOptions = { retry: false } as const;

// Passport getters reconcile awards and must never be replayed.
const readRpcs = new Set([
  "get_activity_page",
  "get_activity_unseen_count",
  "get_app_release_policy_v1",
  "get_comment_page_v1",
  "get_discover_profiles_page_v1",
  "get_enabled_regions",
  "get_feed_page_v1",
  "get_feed_venue_cards_v1",
  "get_location_favorite",
  "get_mention_spans_v1",
  "get_profile_favorites",
  "get_profile_regular_places",
  "get_regulars_for_locations",
  "search_mention_candidates_v1",
]);

function operationFor(method: string, path: string) {
  if (
    (method === "GET" || method === "HEAD") &&
    /^\/rest\/v1\/[^/]+$/.test(path)
  )
    return "read";
  if (method !== "POST") return null;
  // Signing downloads only. Uploads, review writes and unknown RPCs stay single-shot.
  if (/^\/storage\/v1\/object\/sign\/review_images(?:\/|$)/.test(path))
    return "read";
  const rpc = /^\/rest\/v1\/rpc\/([^/]+)$/.exec(path)?.[1];
  if (!rpc) return null;
  if (readRpcs.has(rpc)) return "read";
  // Preserve the existing gateway-only policy for these two idempotent writes.
  if (rpc === "register_push_token" || rpc === "mark_activity_seen_through")
    return "idempotent";
  return null;
}

function metricOperation(path: string): RetryOutcome["operation"] {
  switch (path) {
    case "/rest/v1/spirits":
      return "spirits";
    case "/rest/v1/types":
      return "types";
    case "/rest/v1/profiles":
      return "profiles";
    case "/rest/v1/rpc/get_activity_unseen_count":
      return "activity";
    case "/rest/v1/rpc/get_discover_profiles_page_v1":
      return "discovery";
    case "/rest/v1/rpc/get_feed_page_v1":
      return "feed";
    default:
      return path.startsWith("/storage/")
        ? "review_signing"
        : path.startsWith("/rest/v1/rpc/")
          ? "rpc"
          : "table";
  }
}

function retryDelay(response: Response | undefined, fallback: number) {
  const value = response?.headers?.get("Retry-After");
  if (!value) return fallback;
  const delay = /^\d+$/.test(value)
    ? Number(value) * 1000
    : Date.parse(value) - Date.now();
  return Number.isFinite(delay) ? Math.max(fallback, delay) : fallback;
}

export const createTransientRetryFetch = ({
  supabaseUrl,
  fetchImpl,
}: {
  supabaseUrl: string;
  fetchImpl?: Fetch;
}): Fetch => {
  const origin = new URL(supabaseUrl).origin;
  return async (input, init) => {
    const doFetch = fetchImpl ?? fetch;
    // Supabase passes URL strings with reusable JSON bodies. Do not replay a
    // Request object or stream whose body may already have been consumed.
    const reusable = typeof input === "string" || input instanceof URL;
    const url = new URL(reusable ? String(input) : input.url);
    const method = (init?.method ?? "GET").toUpperCase();
    const operation = operationFor(method, url.pathname);
    if (
      !operation ||
      !reusable ||
      url.origin !== origin ||
      (init?.body != null && typeof init.body !== "string")
    )
      return doFetch(input, init);

    let attempts = 0;
    let reason: RetryOutcome["reason"] | undefined;
    const report = (outcome: RetryOutcome["outcome"]) => {
      if (reason === undefined || init?.signal?.aborted) return;
      reportRetryOutcome({
        operation:
          operation === "idempotent"
            ? "idempotent"
            : metricOperation(url.pathname),
        attempts,
        reason,
        outcome,
      });
    };
    const run = async (signal?: AbortSignal | null) => {
      for (let attempt = 0; ; attempt++) {
        attempts = attempt + 1;
        const delay = RETRY_DELAYS_MS[attempt];
        let response: Response | undefined;
        try {
          response = await doFetch(input, { ...init, signal });
          if (!GATEWAY_ERRORS.has(response.status)) return response;
          reason = response.status;
          if (
            delay === undefined ||
            signal?.aborted ||
            (operation === "idempotent" && response.status === 520)
          )
            return response;
        } catch (error) {
          if (
            operation !== "read" ||
            delay === undefined ||
            signal?.aborted ||
            (error instanceof Error && error.name === "AbortError") ||
            !isNetworkError(error)
          )
            throw error;
          reason = "network";
        }
        const backoff = retryDelay(response, delay);
        if (response && backoff > 5000) return response;
        await waitForRetry(backoff, signal);
        if (signal?.aborted)
          throw Object.assign(new Error("Request was aborted"), {
            name: "AbortError",
          });
      }
    };
    try {
      const response =
        operation === "idempotent"
          ? await run(init?.signal)
          : await withReadDeadline(init?.signal, run);
      report(response.ok ? "recovered" : "failed");
      return response;
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        reason = "deadline";
        report("timeout");
      } else if (!(error instanceof Error && error.name === "AbortError")) {
        report("failed");
      }
      throw error;
    }
  };
};

// Shorter than databaseService's 20s outer guard. One budget covers every
// attempt plus backoff. Also settle on transports that ignore AbortSignal.
async function withReadDeadline(
  parent: AbortSignal | null | undefined,
  run: (signal: AbortSignal) => Promise<Response>
) {
  const controller = new AbortController();
  const cancelled = () =>
    Object.assign(new Error("Request was aborted"), { name: "AbortError" });
  if (parent?.aborted) throw cancelled();
  let cancel!: () => void;
  let timer!: ReturnType<typeof setTimeout>;
  const stop = new Promise<never>((_, reject) => {
    cancel = () => {
      reject(cancelled());
      controller.abort();
    };
    parent?.addEventListener("abort", cancel, { once: true });
    timer = setTimeout(() => {
      reject(
        Object.assign(new Error("The request timed out. Please try again."), {
          name: "TimeoutError",
        })
      );
      controller.abort();
    }, 18000);
  });
  try {
    return await Promise.race([run(controller.signal), stop]);
  } finally {
    clearTimeout(timer);
    parent?.removeEventListener("abort", cancel);
  }
}
