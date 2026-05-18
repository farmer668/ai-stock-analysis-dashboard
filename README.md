# AI Stock Analysis Dashboard

## Project Overview

AI Stock Analysis Dashboard is a compact full-stack interview project. A user enters a US stock symbol, the React frontend sends it to the Express backend, the backend fetches stock quote data, calls a real LLM to generate `summary`, `sentiment`, and `risk_level`, validates the LLM JSON response, stores the successful analysis in Supabase, and returns the result to the UI.

## Features

- Stock quote lookup
- Real LLM-based analysis
- Strict JSON parsing and validation
- Supabase persistence
- History records
- React frontend
- Render deployment ready

## Tech Stack

- Frontend: React + Vite
- Backend: Node.js + Express
- Stock data: Stooq CSV API / Stooq market data endpoints
- LLM: Groq API
- Database: Supabase PostgreSQL
- Deployment: Render

## Architecture

User input symbol  
→ React frontend  
→ Express `POST /api/analyze`  
→ Stooq quote API  
→ Groq LLM JSON analysis  
→ `JSON.parse` and field validation  
→ Supabase insert  
→ frontend display and history refresh

## API Endpoints

### GET `/health`

Health check endpoint.

```bash
curl http://localhost:3000/health
```

Response:

```json
{ "status": "ok" }
```

### GET `/api/quote/:symbol`

Fetches quote data for a US stock symbol.

```bash
curl http://localhost:3000/api/quote/AAPL
```

Example response:

```json
{
  "symbol": "AAPL",
  "price": 300.23,
  "change": 2.02,
  "change_percent": 0.6774,
  "raw_quote": {
    "source": "stooq",
    "latest": {
      "date": "2026-05-15",
      "open": 297.9,
      "high": 303.2,
      "low": 296.52,
      "close": 300.23,
      "volume": 54862836
    },
    "previous": {
      "date": null,
      "close": 298.21
    }
  }
}
```

### POST `/api/analyze`

Fetches quote data, calls Groq, validates the JSON analysis, saves it to Supabase, and returns the current analysis.

PowerShell test:

```powershell
$body = @{ symbol = "AAPL" } | ConvertTo-Json -Compress

Invoke-RestMethod `
  -Uri "http://localhost:3000/api/analyze" `
  -Method POST `
  -ContentType "application/json" `
  -Body $body | ConvertTo-Json -Depth 10
```

Example response:

```json
{
  "symbol": "AAPL",
  "quote": {
    "symbol": "AAPL",
    "price": 300.23,
    "change": 2.02,
    "change_percent": 0.6774,
    "raw_quote": {}
  },
  "analysis": {
    "summary": "Apple stock price is increasing.",
    "sentiment": "Bullish",
    "risk_level": "Low"
  },
  "saved": true
}
```

### GET `/api/analyses`

Returns the latest 20 saved analysis records, ordered by `created_at` descending.

```powershell
Invoke-RestMethod `
  -Uri "http://localhost:3000/api/analyses" `
  -Method GET | ConvertTo-Json -Depth 10
```

Returned fields:

```text
id, symbol, price, change, change_percent, summary, sentiment, risk_level, raw_quote, created_at
```

## Environment Variables

Do not commit `.env` files. Never expose backend secrets to the frontend.

### Server

Create `server/.env`:

```env
PORT=3000
GROQ_API_KEY=your_groq_api_key
GROQ_MODEL=llama-3.1-8b-instant
SUPABASE_URL=your_supabase_url
SUPABASE_SERVICE_ROLE_KEY=your_supabase_secret_key
CLIENT_ORIGIN=http://localhost:5173

# Optional local proxy for restricted networks
HTTP_PROXY=http://127.0.0.1:10090
HTTPS_PROXY=http://127.0.0.1:10090
```

Notes:

- `GROQ_API_KEY` must only be stored on the server.
- `SUPABASE_SERVICE_ROLE_KEY` must only be stored on the server.
- `CLIENT_ORIGIN` controls which frontend origin can call the backend. If it is not set locally, the backend defaults to `http://localhost:5173`.
- `HTTP_PROXY` / `HTTPS_PROXY` are optional and only needed in restricted local network environments.

### Client

Create `client/.env`:

```env
VITE_API_BASE_URL=http://localhost:3000
```

`VITE_API_BASE_URL` can be stored in the client because it is only the public backend URL.

## Supabase Setup

Create the `stock_analyses` table in Supabase SQL Editor:

```sql
create table stock_analyses (
  id uuid primary key default gen_random_uuid(),
  symbol text not null,
  price numeric,
  change numeric,
  change_percent numeric,
  summary text not null,
  sentiment text not null,
  risk_level text not null,
  raw_quote jsonb,
  created_at timestamp with time zone default now()
);
```

The backend writes analysis records with the Supabase service role key. The frontend never receives the service role key.

## Prompt Design: Force LLM to Return JSON

The backend uses a strict Groq chat prompt:

- The system message says the model must return only valid JSON.
- The prompt forbids markdown, code fences, explanations, and extra text before or after JSON.
- The user message includes the stock symbol and quote JSON.
- `temperature` is set to `0`.
- The request attempts to use `response_format: { "type": "json_object" }`.

Target JSON:

```json
{
  "summary": "string",
  "sentiment": "Bullish | Neutral | Bearish",
  "risk_level": "Low | Medium | High"
}
```

The backend still treats the model as untrusted output:

1. It optionally strips markdown code fences.
2. It calls `JSON.parse`.
3. It validates that `summary` is a string.
4. It validates `sentiment` is exactly `Bullish`, `Neutral`, or `Bearish`.
5. It validates `risk_level` is exactly `Low`, `Medium`, or `High`.

## Local Development

### Server

```bash
cd server
npm install
npm run dev
```

The backend runs on:

```text
http://localhost:3000
```

### Client

```bash
cd client
npm install
npm run dev
```

The frontend runs on:

```text
http://localhost:5173
```

By default, the frontend calls:

```text
http://localhost:3000
```

## Render Deployment

### Backend: Render Web Service

Recommended settings:

- Root Directory: `server`
- Build Command: `npm install`
- Start Command: `npm start`

Environment variables:

```env
GROQ_API_KEY=your_groq_api_key
GROQ_MODEL=llama-3.1-8b-instant
SUPABASE_URL=your_supabase_url
SUPABASE_SERVICE_ROLE_KEY=your_supabase_secret_key
CLIENT_ORIGIN=https://your-frontend.onrender.com
```

Only add `HTTP_PROXY` / `HTTPS_PROXY` on Render if your deployment environment actually requires a proxy.

### Frontend: Render Static Site

Recommended settings:

- Root Directory: `client`
- Build Command: `npm install && npm run build`
- Publish Directory: `dist`

Environment variable:

```env
VITE_API_BASE_URL=https://your-backend.onrender.com
```

After deployment:

- Set backend `CLIENT_ORIGIN` to the frontend Render domain.
- Set frontend `VITE_API_BASE_URL` to the backend Render domain.

## Debug Notes

### Debug 1: Yahoo Finance 403

Problem: Yahoo Finance returned `403 Forbidden`.

Cause: The unofficial Yahoo Finance endpoint can be affected by region, request headers, and anti-bot behavior.

Solution: Switched quote retrieval to Stooq market data.

### Debug 2: Node.js Fetch Cannot Access Gemini

Problem: PowerShell `curl` could access `generativelanguage.googleapis.com`, but Node.js `fetch` timed out.

Cause: Node.js `fetch` does not automatically use the system proxy.

Solution: Added optional `HTTP_PROXY` / `HTTPS_PROXY` support and configured an `undici` `ProxyAgent` global dispatcher.

### Debug 3: Gemini 429 Quota Exceeded

Problem: Gemini returned `429 RESOURCE_EXHAUSTED`.

Cause: Free-tier quota or rate limit was unavailable for the current key/model.

Solution: Switched to Groq as the real LLM provider.

### Debug 4: Groq Network / 403 Issues

Problem: Groq could fail with `fetch failed`, `ECONNRESET`, or `403`.

Checklist:

- Verify the proxy node can access `https://api.groq.com`.
- Verify `Authorization: Bearer ${GROQ_API_KEY}` is present.
- Verify `GROQ_API_KEY` is loaded from `server/.env`.
- Verify `GROQ_MODEL` is valid.
- Check backend logs for Groq status, status text, and response body.

Solution: Fixed proxy configuration and request headers, and confirmed `GROQ_API_KEY` is only read on the server.

### Debug 5: LLM Invalid JSON / Invalid Summary

Problem: The model returned content that did not satisfy the required `summary`, `sentiment`, and `risk_level` schema.

Solution:

- Strengthened the Groq prompt.
- Set `temperature` to `0`.
- Added `response_format: { "type": "json_object" }`.
- Strip markdown code fences if present.
- Always run `JSON.parse`.
- Validate field types and enum values.
- Return `raw_preview` or `raw_analysis` during debugging.

### Debug 6: Supabase Insert / History Query

Problem: Supabase writes or history reads can fail if the key or schema is wrong.

Checklist:

- `SUPABASE_URL` is set.
- `SUPABASE_SERVICE_ROLE_KEY` is set on the server only.
- `stock_analyses` table exists.
- Column names match the README SQL.

Solution: Use server-side service role key to write `stock_analyses`, then verify persistence with `GET /api/analyses`.

### Extra Debug: Stooq Captcha / Previous Date

Problem: Stooq history pages may return a captcha page instead of the historical table.

Solution: Prefer the history page when available; fallback to Stooq CSV quote data. In fallback mode, `previous.close` is available but `previous.date` may be `null`.

### Extra Debug: Render Stooq Quote Failure

Problem: On Render, `GET /api/quote/AAPL` returned a generic Stooq quote error, but logs did not show whether the request reached Express, whether Stooq failed, or whether parsing failed.

Debug logging added:

```text
[REQUEST] GET /api/quote/AAPL origin=none
[QUOTE] requested symbol: AAPL
[STOOQ] request url: ...
[STOOQ] status: ...
[STOOQ] body preview: ...
[STOOQ] fetch failed: ...
[STOOQ] parse failed: ...
```

Stooq request headers were changed to look more like a normal browser/client request:

```text
User-Agent: Mozilla/5.0
Accept: text/csv,*/*
Accept-Language: en-US,en;q=0.9
```

Resolution:

- First try `https://stooq.com/q/d/l/?s={symbol}.us&i=d`
- If it fails, try `https://stooq.pl/q/d/l/?s={symbol}.us&i=d`
- If both historical CSV download endpoints are blocked or require apikey, fallback to the existing Stooq quote CSV endpoint
- Return clear `details` in API errors so Render responses are actionable

### Extra Debug: PowerShell JSON Body

Problem: PowerShell multiline commands or `curl` quoting can produce invalid JSON bodies.

Solution: Build the request body with PowerShell and pass the variable:

```powershell
$body = @{ symbol = "AAPL" } | ConvertTo-Json -Compress
```

## Screenshots

Placeholders:

- Frontend dashboard screenshot
- Analyze result screenshot
- Supabase table screenshot
- Render deployment screenshot
