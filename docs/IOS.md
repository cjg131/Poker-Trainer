# iPhone and iPad app

The app is a static web build (`npm run build` produces `dist/` with relative
paths), so it wraps cleanly in a native shell with Capacitor.

Steps on the Mac (needs Xcode and an Apple Developer account for TestFlight):

```bash
npm install @capacitor/core @capacitor/ios
npm install -D @capacitor/cli
npx cap init "Hold'em Trainer" com.example.holdemtrainer --web-dir dist
npm run build
npx cap add ios
npx cap sync ios
npx cap open ios       # opens Xcode
```

In Xcode: set the team and bundle id, set the app icon, then
Product > Archive > Distribute App > TestFlight.

Notes:
- Saved progress uses localStorage, which persists inside the app's WebView.
  The Parent view backup works the same way for moving to a new device.
- Video links open YouTube (app or Safari), which is the right behavior for
  crediting the channel.
- The layout already handles phone (narrow oval table) and iPad sizes.
