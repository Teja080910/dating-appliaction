/*
const { getDefaultConfig } = require('expo/metro-config');
const { mergeConfig } = require('@react-native/metro-config');

/!**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * @type {import('@react-native/metro-config').MetroConfig}
 *!/
const config = {
  transformer: {
    unstable_workerThreads: true,
  },
  watcher: {
    unstable_workerThreads: true,
  },
};

module.exports = mergeConfig(getDefaultConfig(__dirname), config);
*/
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);

// Never watch generated native build output. These folders can contain
// hundreds of thousands of files (expo-modules-core/android/build alone can be
// >1 GB) and exhaust the Linux inotify watcher limit (ENOSPC).
config.resolver = {
  ...config.resolver,
  nodeModulesPaths: [path.resolve(__dirname, 'node_modules')],
  sourceExts: ['expo.ts', 'expo.tsx', 'expo.js', 'expo.jsx', 'ts', 'tsx', 'js', 'jsx', 'json', 'cjs'],
  blockList: [
    /node_modules[\\/].*[\\/]android[\\/]build[\\/].*/,
    /node_modules[\\/].*[\\/]ios[\\/]build[\\/].*/,
    /node_modules[\\/].*[\\/]\.gradle[\\/].*/,
    /[\\/]android[\\/]app[\\/]build[\\/].*/,
    /[\\/]android[\\/]build[\\/].*/,
    /[\\/]android[\\/]\.gradle[\\/].*/,
    /[\\/]ios[\\/]build[\\/].*/,
    /[\\/]ios[\\/]Pods[\\/].*/,
  ],
};

module.exports = config;
