# PokerKit Equity Worker

This Firebase Python Function codebase owns range-versus-range Hold'em equity. The React app calls it through `/api/equity`.

## Local Test

Use a supported Python 3.13 environment:

```bash
cd functions-poker
python3.13 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python -m unittest test_equity_service.py -v
.venv/bin/python dev_server.py
```

The development worker listens at `http://127.0.0.1:5055/equity`.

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

## Deploy to Firebase

From the repository root:

```bash
firebase deploy --only functions:poker
```

Set `POKER_EQUITY_ENDPOINT` in the Next.js deployment to the deployed `calculateEquity` HTTPS URL. If it is unset, Next.js uses the local worker at `http://127.0.0.1:5055/equity`.

## Important Boundaries

- PokerKit is the canonical range and hand-equity engine.
- Next.js validates requests and provides one stable application endpoint.
- The Firebase Python function owns production calculation.
- The development server is not for production deployment.
- Public requests should later receive authentication and rate limits before removing cost caps.
