const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");
const { getSentryExpoConfig } = require("@sentry/react-native/metro");
const {
  wrapWithReanimatedMetroConfig,
} = require("react-native-reanimated/metro-config");

/** @type {import('expo/metro-config').MetroConfig} */
const config = getSentryExpoConfig(__dirname, { getDefaultConfig });

// Keep Metro from crawling folders the native app never imports: the
// separate Next.js admin app (its .next build output grows to gigabytes while
// its dev server runs) and local marketing output. Crawling them can run the
// bundler out of memory on a cold start.
const escapeForRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const projectRoot = escapeForRegExp(path.resolve(__dirname));
const existingBlockList = [config.resolver.blockList ?? []].flat();
config.resolver.blockList = [
  ...existingBlockList,
  new RegExp(`^${projectRoot}[\\/](admin|output)[\\/].*`),
];

module.exports = wrapWithReanimatedMetroConfig(config);
