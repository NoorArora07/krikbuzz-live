# Krikbuzz Live

Real-time cricket match centre with AI: live scoreboard, ball feed, predictions, leaderboard, moderated fan chat and "Ask the match".

**Stack:** React + Vite, Node + Express + ws (TypeScript), Postgres (Supabase), Groq with Gemini fallback, Render.

## Run locally
1. `cp server/.env.example server/.env` and fill it in
2. `cd server && npm install && npm run dev`
3. In a second terminal: `cd client && npm install && npm run dev`

## Test
- `npm test`: unit tests
- `npm run contract -- <url>`: API contract against a running server
- `npm run load -- <url>`: 50 WebSocket clients and reconnect replay

(all from `server/`)

## API
| Method | Path | Auth |
|---|---|---|
| GET | /api/health, /api/matches | none |
| POST | /api/auth/signup, /api/auth/login | none |
| GET | /api/matches/:id/balls?since=, /state, /leaderboard, /chat | none |
| POST | /api/matches/:id/predictions, /chat, /ask | fan |
| POST | /api/matches/:id/simulate | admin |
| WS | /ws?matchId=demo&since= | none |

## Choices made
- Overs are numbered from 1 in the API. Only the next over is open for predictions.
- A "next" bucket means a neighbouring one (3 points).
- The last 3 demo loops are kept, so replay covers those.

## Not done
Redis scale-out (G1) and push notifications.
