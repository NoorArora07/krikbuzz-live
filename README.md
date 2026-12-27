# Krikbuzz Live

Real-time cricket match centre with AI: live scoreboard, ball feed, run chart, predictions, leaderboard, moderated fan chat, "Ask the match" (text and voice), AI commentary and innings summaries, wicket alerts and an offline scorecard.

**Stack:** React + Vite, Node + Express + ws (TypeScript), Postgres (Supabase), Groq with Gemini fallback, Render.

**Live:** https://krikbuzz-live-fb7x.onrender.com

## Test logins
| Role | Email | Password |
|---|---|---|
| Admin | admin@example.com | 123456 |
| Fan | fan@example.com | tryabc |

## Feature status
| Feature | Status |
|---|---|
| M1 auth and roles, M2 live feed, M3 realtime and replay | Done |
| M4 predictions and leaderboard, M5 moderated chat | Done |
| M6 AI commentary and Ask, M7 mobile UI and accessibility basics | Done |
| G1 Redis scale-out | Built, not yet verified on two instances |
| G2 innings summary | Done |
| Push alerts, offline scorecard, voice Ask | Built |

## AI usage log
| Tool | Used for |
|---|---|
| Claude | Review against the brief; sending scores with each ball; reconnect on silent sockets; serialise-once fan-out; unknown-player refusal; voiding unbowled picks; CI contract job; README sections |
| Groq | Commentary, moderation, question classification, summary intro |

## Run locally
1. `cp server/.env.example server/.env` and fill it in
2. `cd server && npm install && npm run dev`
3. In a second terminal: `cd client && npm install && npm run dev`

## Test
- `npm test`: unit tests and a WebSocket replay test (also run by GitHub Actions)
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
| GET | /api/matches/:id/predictions/me | fan |
| POST | /api/auth/logout, /api/push/subscribe | fan |
| GET | /api/ai-status, /api/push/key | none |
| POST | /api/matches/:id/simulate | admin |
| WS | /ws?matchId=demo&since= | none |

## Choices made
- Overs are numbered from 1 in the API. Only upcoming overs that are about to start can be predicted. During a chase, `innings 1, over 1` means the next match.
- A "next" bucket means a neighbouring one (3 points).
- The last 3 demo loops are kept, so replay covers those.
- The demo is a simulated match that repeats, with made-up scores.

## Scaling out
Set `REDIS_URL` on every server. They share all messages through Redis pub/sub, and one of them holds a lease and runs the simulator.

## Limits
Rate limits are kept per server. Voice input needs a browser with speech recognition. On iPhone, alerts need the app added to the home screen.
