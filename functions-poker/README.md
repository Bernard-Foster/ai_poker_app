# PokerKit Worker

This Firebase Python codebase owns range-versus-range Hold'em equity and RiverLab's heads-up, street-agnostic Hold'em solver. The React app calls them through `/api/equity` and `/api/solver`.

## Local Test

Use a supported Python 3.13+ environment:

```bash
cd functions-poker
python3.13 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python -m unittest test_equity_service.py test_solver_service.py test_multi_street_solver_service.py test_equity_http.py -v
.venv/bin/python dev_server.py
```

The development worker listens at `http://127.0.0.1:5055` with `/equity` and `/solver` routes.

In another terminal, run the web app from `web-app`:

```bash
npm run dev
```

Open `http://127.0.0.1:3000/?view=ranges` and select **Run equity**.

## Request

```json
{
  "ranges": ["AA,KK,AKs", "QQ-TT,AQs+,AQo"],
  "board": "",
  "iterations": 25000
}
```

A board must contain 0, 3, 4, or 5 cards. Requests support 2-9 players and 100-100,000 iterations.

## Solver Request

```json
{
  "hero": "AsAh",
  "opponentRange": "72o",
  "board": "AcKdQh9s2c",
  "pot": 100,
  "stacks": [1000, 1000],
  "iterations": 500,
  "seed": 7
}
```

The street-agnostic solver accepts preflop, flop, turn, or river roots and externally samples compatible remaining board cards. An optional `rootState` preserves captured actor, stacks, investments, current-street contributions, pending bet, checked state, blinds, antes, Hero position, and action history. Responses include deterministic convergence checkpoints plus a `quality` summary. The sampled best-response gap is measured only against the current heads-up abstraction and exact Hero hand; it is not exact game-tree exploitability. Its current scope remains one Hero hand versus one opponent range, fixed pot bet sizes, and one re-raise per street. It is not multiway or ICM-aware.

## Deploy to Firebase

The Firebase CLI detects `package.json` in this directory as a Node.js
codebase. For Python deployment, use an isolated staging copy without that
file and remove the poker codebase's Node predeploy commands from the staging
configuration. From the staging root, deploy the secure functions:

```bash
firebase deploy --only functions:poker:calculate_equity_secure,functions:poker:solve_holdem_spot_secure
```

Set `POKER_EQUITY_ENDPOINT` and `POKER_SOLVER_ENDPOINT` in the Next.js deployment to the deployed HTTPS URLs. If unset, Next.js uses the secure functions in production and local worker routes in development. The deployed workers require a registered Firebase ID token in the `Authorization: Bearer ...` header.

## Important Boundaries

- PokerKit is the canonical range and hand-equity engine.
- Next.js validates requests and provides one stable application endpoint.
- The Firebase Python function owns production calculation.
- The development server is not for production deployment.
- Authentication does not limit usage or guarantee a billing cap.
