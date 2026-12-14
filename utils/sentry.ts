import Constants from "expo-constants";
import * as Updates from "expo-updates";
import * as Sentry from "@sentry/react-native";
import {
  isNetworkError,
  registerErrorReporter,
  registerRetryReporter,
} from "@/utils/log";

const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
const enableOutsideProduction =
  process.env.EXPO_PUBLIC_SENTRY_ENABLE_OUTSIDE_PROD === "1";
const sendStartupTestEvent =
  process.env.EXPO_PUBLIC_SENTRY_SEND_STARTUP_TEST_EVENT === "1";
const appEnvironment =
  Constants.expoConfig?.extra?.environment ??
  process.env.EXPO_PUBLIC_SENTRY_ENVIRONMENT ??
  "development";
const isProduction = appEnvironment === "production";
const isEnabled = Boolean(dsn) && (isProduction || enableOutsideProduction);

Sentry.init({
  dsn,
  enabled: isEnabled,
  environment: String(appEnvironment),
  sendDefaultPii: false,
  tracesSampleRate: isProduction ? 0.1 : 0,
});

const safeErrorDetails = (value: unknown) => {
  if (!value || typeof value !== "object") return undefined;
  const record = value as Record<string, unknown>;
  return Object.fromEntries(
    ["name", "message", "code", "status"].flatMap((key) => {
      const detail = record[key];
      return typeof detail === "string" || typeof detail === "number"
        ? [[key, detail]]
        : [];
    })
  );
};

registerRetryReporter((result) => {
  const attributes = { ...result, reason: String(result.reason) };
  Sentry.addBreadcrumb({
    category: "network.retry",
    level: result.outcome === "recovered" ? "info" : "warning",
    message: `Supabase ${result.operation} ${result.outcome}`,
    data: attributes,
  });
  Sentry.metrics.count("supabase.request.retry", 1, { attributes });
});

registerErrorReporter((...args: unknown[]) => {
  const context = args
    .filter((value): value is string => typeof value === "string")
    .join(" ")
    .trim();
  const exception = args.find((value) => value instanceof Error);
  const errorLike = args.find(
    (value) => value && typeof value === "object" && !(value instanceof Error)
  );

  // A device losing connectivity is not an app defect, and every failure in
  // that window (upload, feed, activity badge, push registration) would land
  // as its own issue. Keep a breadcrumb for context on any later real event.
  if (args.some(isNetworkError)) {
    Sentry.addBreadcrumb({
      category: "network",
      level: "warning",
      message: context || "Request failed while offline",
    });
    return;
  }

  if (exception) {
    Sentry.captureException(exception, {
      extra: context ? { context } : undefined,
    });
    return;
  }

  const errorDetails = errorLike ? safeErrorDetails(errorLike) : undefined;
  const detailMessage =
    typeof errorDetails?.message === "string" ? errorDetails.message : "";
  Sentry.captureMessage(
    [context, detailMessage].filter(Boolean).join(" ") ||
      "Application error reported",
    {
      level: "error",
      extra: errorDetails ? { error: errorDetails } : undefined,
    }
  );
});

const manifest = Updates.manifest;
const metadata =
  manifest && "metadata" in manifest ? manifest.metadata : undefined;
const updateGroup =
  metadata && typeof metadata === "object" && "updateGroup" in metadata
    ? metadata.updateGroup
    : undefined;

if (updateGroup) {
  Sentry.setTag("expo.updateGroup", String(updateGroup));
}

if (isEnabled && sendStartupTestEvent) {
  Sentry.captureMessage("Tini Time Club Sentry startup test", {
    level: "info",
    tags: {
      "sentry.test": "startup",
    },
  });
  void Sentry.flush();
}

export { Sentry };
