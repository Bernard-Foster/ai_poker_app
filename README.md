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
  Imported reviews keep their analysis panel, but need an opponent range and
  verified analysis before AI hand-review coaching is available.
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

### AI Coach Preview

The private Gemini coach preview requires a signed-in, explicitly allowed
account. It permits 10 requests per UTC day, including requests that fail after
the quota is reserved. The quota is not a project-wide billing cap. Hand review
facts are sent to the Gemini API for explanation; Gemini does not determine the
grade. The API key and preview account UID are stored as Firebase function
secrets, not in the browser or source code.
For a completed hand with a full bot trace, open its bot replay and select
**Explain this bot decision with AI**. The completed hand and trace are sent
to Gemini. Older diagnostic-only replays cannot use this feature.
When deploying the web backend, set `GEMINI_COACH_ENDPOINT` to the deployed
`previewExplainHand` URL; the Gemini API key belongs only in the function secret.

### Authentication and costs

Tournament, equity, solver, multiplayer, coaching, and lesson computations
require a registered Firebase account; anonymous accounts are not accepted.
Tournament checkpoints are bound to their owner's UID and remain in the
existing TTL-managed collection. Old guest checkpoints are not migrated, and
old guest games and older preview server revisions are no longer accessible.

Signing up does not prevent abuse or provide a spending cap. Public site
content and some Firebase data or storage resources can still incur charges,
and Firebase services may incur baseline or denied-request costs. There are
no new usage quotas, and Square payments and premium entitlements are not
integrated. The private Gemini coach retains its separate 10-request daily
limit described above.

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
