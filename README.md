# RiverLab 2.2.0

RiverLab is a React and Next.js poker training application backed by Firebase.
The active web application lives in `web-app/` and the Firebase backend lives in
`functions/`.

## What's New

- **Tournament Lab:** play customizable bot fields with a 100 BB default starting
  stack, adjustable bet and raise sizing, and a visible dealer button. Animated
  status indicators show when a move is being processed or a hand is being dealt.
- **Bot intelligence:** profile- and position-aware ranges, postflop texture
  analysis, sizing, opponent tendencies, tournament-pressure heuristics, and
  decision-trace replay support focused practice.
- **History and review:** completed hands can be exported during a tournament,
  including after elimination. Saved hands can also be exported from History;
  Progress shows bot tendencies and sample-aware drill suggestions.
- **Server-backed games:** tournament checkpoints are stored in Firestore so a
  server restart or a different instance does not discard an active game.
- **Multiplayer MVP:** signed-in players can create or join an invited room,
  play a server-authoritative hand, and export a completed hand.

Tournament checkpoints expire seven days after the last game action when
Firestore TTL is enabled. Refreshing the page does not currently restore the
active tournament view. Completed hand histories are stored locally in the
browser, subject to a 500-hand/100 MB per-owner retention limit; they are not a
cloud history backup. Firestore usage may incur charges.

These bot and tournament-pressure models are training heuristics, not a claim of
GTO play or full ICM calculation. Solver-derived assessments identify their
evidence and quality separately.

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

### Run Tournament Tests

Run the engine and history checks:

```bash
cd web-app
npm run test:tournaments
npx tsx src/lib/tournament/checkpoint-smoke.ts
```

For browser tests, keep the development server running in another terminal:

```bash
cd web-app
npx playwright test tests/tournament-starting-stack.spec.ts tests/tournament-dealer-button.spec.ts tests/tournament-bust-export.spec.ts tests/tournament-saved-export.spec.ts tests/tournament-loading.spec.ts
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
