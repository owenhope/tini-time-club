import "server-only";
import { importPKCS8, SignJWT } from "jose";
import { JWT } from "google-auth-library";
import { gunzipSync } from "node:zlib";
import { unstable_cache } from "next/cache";
import { APP_STORE_ID, ANDROID_PACKAGE } from "@/lib/appStoreLink.mjs";
import type { DateRange } from "@/lib/range";
import {
  appleStoreReport,
  playStoreReport,
  parseReport,
  emptyStoreReport,
  type AppleBatch,
  type ReportRow,
} from "./storeModel";

async function parallel<T, R>(
  items: T[],
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(4, items.length) }, async () => {
      while (cursor < items.length) {
        const i = cursor++;
        results[i] = await fn(items[i]);
      }
    })
  );
  return results;
}
async function bytes(response: Response) {
  if (!response.ok) throw new Error(`Report download HTTP ${response.status}`);
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Empty response");
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 30_000_000) {
      await reader.cancel();
      throw new Error("Report too large");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

type Resource = {
  id: string;
  attributes: {
    name?: string;
    accessType?: string;
    processingDate?: string;
    url?: string;
    stoppedDueToInactivity?: boolean;
  };
};
async function loadApple() {
  const e = process.env;
  if (
    !e.APP_STORE_ANALYTICS_KEY_ID ||
    !e.APP_STORE_ANALYTICS_ISSUER_ID ||
    !e.APP_STORE_ANALYTICS_PRIVATE_KEY
  )
    return null;
  const key = await importPKCS8(
    e.APP_STORE_ANALYTICS_PRIVATE_KEY.replace(/\\n/g, "\n"),
    "ES256"
  );
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: "ES256", kid: e.APP_STORE_ANALYTICS_KEY_ID })
    .setIssuer(e.APP_STORE_ANALYTICS_ISSUER_ID)
    .setAudience("appstoreconnect-v1")
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(key);
  const signal = AbortSignal.timeout(55000);
  async function list(path: string): Promise<Resource[]> {
    let url: string | undefined =
      `https://api.appstoreconnect.apple.com/v1/${path}`;
    const rows: Resource[] = [];
    for (let page = 0; url && page < 10; page++) {
      if (new URL(url).origin !== "https://api.appstoreconnect.apple.com")
        throw new Error("Invalid pagination");
      const response: Response = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
        signal,
      });
      if (!response.ok) throw new Error("Apple report request failed");
      const body: { data: Resource[]; links?: { next?: string } } =
        await response.json();
      if (!Array.isArray(body.data)) throw new Error("Invalid Apple response");
      rows.push(...body.data);
      url = body.links?.next;
    }
    if (url) throw new Error("Report pagination exceeded");
    return rows;
  }
  const requests = await list(
    `apps/${APP_STORE_ID}/analyticsReportRequests?limit=200`
  );
  const definitions = (
    await parallel(
      requests,
      async (request) =>
        await list(`analyticsReportRequests/${request.id}/reports?limit=200`)
    )
  ).flat();
  async function report(name: string): Promise<AppleBatch[]> {
    const reports = definitions.filter((r) => r.attributes.name === name);
    const instances = (
      await parallel(reports, (r) =>
        list(
          `analyticsReports/${r.id}/instances?filter[granularity]=DAILY&limit=200`
        )
      )
    ).flat();
    if (instances.length > 500) throw new Error("Too many report instances");
    return parallel(instances, async (instance) => {
      const processed = instance.attributes.processingDate;
      if (!processed) throw new Error("Missing processing date");
      const segments = await list(
        `analyticsReportInstances/${instance.id}/segments?limit=200`
      );
      const rows = (
        await parallel(segments, async (segment) => {
          const url = new URL(segment.attributes.url ?? "");
          if (url.protocol !== "https:") throw new Error("Invalid report URL");
          // Signed download links are supplied by Apple. Never forward the API JWT.
          const data = await bytes(
            await fetch(url, { cache: "no-store", signal })
          );
          return parseReport(
            gunzipSync(data, { maxOutputLength: 100_000_000 }).toString("utf8"),
            "\t"
          );
        })
      ).flat();
      return { processed, rows };
    });
  }
  const [downloads, discovery] = await Promise.all([
    report("App Downloads Standard"),
    report("App Store Discovery and Engagement Standard"),
  ]);
  return { downloads, discovery };
}
const cachedApple = unstable_cache(loadApple, ["apple-acquisition-v1"], {
  revalidate: 900,
});
export async function fetchAppleStore(range: DateRange) {
  try {
    const data = await cachedApple();
    if (!data)
      return emptyStoreReport(
        "unconfigured",
        "Connect an App Store Connect analytics key to load acquisition reports."
      );
    if (!data.downloads.length && !data.discovery.length)
      return emptyStoreReport(
        "pending",
        "Connected to Apple. The first analytics reports are still being prepared, usually within 1–2 days of the request. Charts will populate automatically when Apple publishes them."
      );
    const report = appleStoreReport(
      data.downloads,
      data.discovery,
      range,
      String(APP_STORE_ID)
    );
    return {
      ...report,
      message:
        "Apple reports can lag by 2–3 days and apply privacy thresholds. Missing days remain blank. Conversion shown here is downloads ÷ non-unique icon impressions, not Apple’s unique-device conversion rate.",
    };
  } catch {
    return emptyStoreReport(
      "error",
      "Couldn’t load Apple acquisition reports. Refresh to retry or check the analytics key’s access."
    );
  }
}

async function loadPlay(from: string, to: string) {
  const {
    GOOGLE_PLAY_REPORTS_BUCKET: bucket,
    GOOGLE_PLAY_CLIENT_EMAIL: email,
    GOOGLE_PLAY_PRIVATE_KEY: key,
  } = process.env;
  if (!bucket || !email || !key) return null;
  if (!/^pubsite_prod_rev_\d+$/.test(bucket)) throw new Error("Invalid bucket");
  const client = new JWT({
    email,
    key: key.replace(/\\n/g, "\n"),
    scopes: ["https://www.googleapis.com/auth/devstorage.read_only"],
  });
  const { token } = await client.getAccessToken();
  if (!token) throw new Error("Missing token");
  const months: string[] = [];
  const current = new Date(from.slice(0, 7) + "-01T00:00:00Z");
  while (current.toISOString().slice(0, 7) <= to.slice(0, 7)) {
    months.push(current.toISOString().slice(0, 7).replace("-", ""));
    current.setUTCMonth(current.getUTCMonth() + 1);
  }
  const signal = AbortSignal.timeout(45000);
  async function files(
    type: "installs" | "store_performance"
  ): Promise<ReportRow[]> {
    return (
      await parallel(months, async (month) => {
        const name = `stats/${type}/${type}_${ANDROID_PACKAGE}_${month}_country.csv`;
        const url = `https://storage.googleapis.com/storage/v1/b/${bucket}/o/${encodeURIComponent(name)}?alt=media`;
        const response: Response = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` },
          cache: "no-store",
          signal,
        });
        if (response.status === 404) return [];
        const data = await bytes(response);
        const encoding =
          data[0] === 255 && data[1] === 254
            ? "utf-16le"
            : data[0] === 254 && data[1] === 255
              ? "utf-16be"
              : "utf-8";
        return parseReport(new TextDecoder(encoding).decode(data), ",");
      })
    ).flat();
  }
  const [installs, performance] = await Promise.all([
    files("installs"),
    files("store_performance"),
  ]);
  return { installs, performance };
}
const cachedPlay = unstable_cache(loadPlay, ["play-acquisition-v1"], {
  revalidate: 900,
});
export async function fetchPlayStore(range: DateRange) {
  try {
    const data = await cachedPlay(
      range.since.toISOString().slice(0, 10),
      range.until.toISOString().slice(0, 10)
    );
    if (!data)
      return emptyStoreReport(
        "unconfigured",
        "Connect the Google Play reporting bucket and a service account with global View app information access."
      );
    if (!data.installs.length && !data.performance.length)
      return emptyStoreReport(
        "pending",
        "Connected to Google Play. No export files are available for these months yet. Reports normally lag by 3–7 days."
      );
    return {
      ...playStoreReport(
        data.installs,
        data.performance,
        range,
        ANDROID_PACKAGE
      ),
      message:
        "Google Play exports can lag by 3–7 days. Installs count devices; conversion is listing acquisitions ÷ listing visitors. Visitors are daily totals, not deduplicated across the whole period. These exports do not include total store impressions.",
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : "Unknown error";
    // Never log upstream response bodies, signed URLs, or credential errors.
    const safeReason =
      /^Report download HTTP \d{3}$/.test(reason) ||
      [
        "Missing report date",
        "Malformed row",
        "Invalid report count",
        "Invalid report date",
        "Malformed report",
      ].includes(reason)
        ? reason
        : "Connection or decoding failure";
    console.error("Google Play analytics:", safeReason);
    if (reason === "Report download HTTP 403")
      return emptyStoreReport(
        "error",
        "Google authenticated the service account but denied access to its report files. The account needs global View app information and download bulk reports permission. If this is already saved, Google may still be applying the change; contact Play Console support if access remains blocked."
      );
    return emptyStoreReport(
      "error",
      "Couldn’t load Google Play acquisition reports. Check the reporting bucket and the service account’s global View app information permission."
    );
  }
}
