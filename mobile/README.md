# SP HOMES 360° — native mobile project

This is a React Native / Expo SDK 54 app alongside the existing web ERP. It is **not** a WebView. It talks only to the existing SP HOMES Worker over `/api/mobile/*`; it does not contain passwords, storage keys or a database copy.

## Run and verify
From `/app/mobile` run `npm install`, then `EXPO_PUBLIC_BACKEND_URL=<public SP HOMES origin> npx expo start` to open it in Expo Go on iOS/Android. The origin is public configuration, **not** a secret; it must be the same backend as the existing ERP, with HTTPS on real phones. In this workspace `app.config.js` also reads the environment's `preview_endpoint` when `EXPO_PUBLIC_BACKEND_URL` is absent. Never use a localhost-only address for a physical phone.

Static checks: `npx tsc --noEmit`, `npx expo-doctor`, `npx expo export --platform web`. The current ARM64 builder cannot execute its x86_64 Hermes bytecode compiler; `npx expo export --platform android --no-bytecode` and iOS equivalent verify JS bundling **only**, not signed device installs. Build profiles are in `eas.json`; signing, a stable backend origin and real Android/iPhone smoke tests must be completed separately.

Admin, department staff, distributor, distributor field sales and company field sales use their existing account logins. Expo SecureStore holds the opaque mobile session on devices; the backend checks its original D1 session and account status for every call. Browser preview sessions are intentionally memory-only. Product/attendance/process writes go through the existing server rules; sales displays are account-scoped read-only in this foundation. No offline queue or Tally connector exists yet.