import type { CapacitorConfig } from '@capacitor/cli'

// MYRA iOS shell (Capacitor).
// The app loads the live, server-rendered MYRA site inside a native wrapper.
// IMPORTANT: appId is the permanent App Store identity — do not change after the
// first submission. Switching to native (Swift/React Native) later reuses this id.
const config: CapacitorConfig = {
  appId: 'uk.co.myraassistant.app',
  appName: 'MYRA',
  webDir: 'cap-shell',
  server: {
    // The app opens straight into the private-stylist member area. Not-signed-in
    // users are sent through the member sign-in flow by the server.
    // Looks is the home room (2026-12-02); /me itself also redirects a fresh open there.
    url: 'https://www.myraassistant.co.uk/me/looks',
    // Allow the in-app browser to navigate the live site over HTTPS.
    allowNavigation: ['www.myraassistant.co.uk', 'myraassistant.co.uk'],
  },
  ios: {
    // 'never' (2026-12-02): the page runs under the clock and the home bar
    // and keeps itself clear with env(safe-area-inset-*). With 'always' the
    // scroll view inset the page AND the page padded itself, and iOS slid
    // between the two as she scrolled — the fixed header and tab bar moved.
    contentInset: 'never',
  },
  plugins: {
    // A push that arrives while the app is open still shows as a banner.
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
  },
}

export default config
