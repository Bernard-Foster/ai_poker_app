# poker_app

A new Flutter project.

## Getting Started

### Run the Web App

```bash
cd web-app
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and stop the server with
`Ctrl+C`.

To use another port when `3000` is occupied:

```bash
npm run dev -- --port 3001
```

### Run Navigation Tests

Keep the development server running, then use another terminal:

```bash
cd web-app
npx playwright test tests/navigation.spec.ts
```

### Validate Production Builds

```bash
cd functions
npm run lint
npm run build

cd ../web-app
npm run build
```

### Run the Firebase Multiplayer Emulator Test

Build the Functions code first, then run this from the repository root:

```bash
JAVA_HOME=/opt/homebrew/opt/openjdk@25/libexec/openjdk.jdk/Contents/Home \
  firebase emulators:exec \
  --project demo-riverlab-multiplayer \
  --only firestore \
  "node functions/lib/lib/multiplayer-emulator.js"
```

If navigation appears stale or unresponsive, restart the development server and
hard-refresh the browser.

## Game State Export Feature

The core logic for generating `GameStateSnapshot` and logging game events has been implemented in the core services.
⚠️ **NOTE:** The current implementation is in a Dart/Flutter structure and must be refactored into the JavaScript/TypeScript React environment.

This project is a starting point for a Flutter application.

A few resources to get you started if this is your first Flutter project:

- [Lab: Write your first Flutter app](https://docs.flutter.dev/get-started/codelab)
- [Cookbook: Useful Flutter samples](https://docs.flutter.dev/cookbook)

For help getting started with Flutter development, view the
[online documentation](https://docs.flutter.dev/), which offers tutorials,
samples, guidance on mobile development, and a full API reference.
