# RiverLab

RiverLab is a React and Next.js poker training application backed by Firebase.
The active web application lives in `web-app/` and the Firebase backend lives in
`functions/`.

## Project Layout

- `web-app/`: Next.js 16, React 19, Playwright, and browser Firebase client
- `functions/`: Node.js Firebase Cloud Functions
- `functions-poker/`: Python poker solver service
- `firestore.rules`: Firestore Security Rules
- `MULTIPLAYER_MVP_PLAN.md`: multiplayer implementation and continuation plan

## Getting Started

### Install Dependencies

```bash
npm --prefix web-app install
npm --prefix functions install
```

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
