import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.splitledger.app',
  appName: 'SplitLedger',
  webDir: 'public',
  server: {
    url: 'https://splitledger-app-one.vercel.app/',
    cleartext: false,
  },
};

export default config;
