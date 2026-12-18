// metro.config.js
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
// This Metro version does not support the legacy watcher worker-thread option.
if (config.watcher) delete config.watcher.unstable_workerThreads;

// Allow .tflite model files to be bundled as assets
config.resolver.assetExts.push("tflite");

// react-native-vision-camera + reanimated need these
config.resolver.sourceExts.push("cjs");

module.exports = config;