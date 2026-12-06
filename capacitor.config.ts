import type { CapacitorConfig } from '@capacitor/cli';

// This identifier is deliberately separate from the future store application.
// Bundle local assets; a remote server.url must never replace the lab bundle.
const config: CapacitorConfig = {
  appId: 'app.caloritracker.lab',
  appName: 'Calori Lab',
  webDir: 'dist-mobile',
  loggingBehavior: 'none',
  server: {
    hostname: 'localhost',
    androidScheme: 'https',
    iosScheme: 'capacitor',
    cleartext: false,
  },
  android: { allowMixedContent: false },
  // The native bundle applies the safe area inside its own scrollports.
  ios: { contentInset: 'never' },
};

export default config;
