import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.shinobitrail.forestcoin',
  appName: 'Shinobi Trail',
  webDir: 'dist',
  android: {
    backgroundColor: '#07110c',
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      backgroundColor: '#07110c',
      showSpinner: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#07110c',
      overlaysWebView: true,
    },
  },
};

export default config;
