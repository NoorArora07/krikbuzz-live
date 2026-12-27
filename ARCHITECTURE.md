# Architecture

```
Browser ──HTTP──► Express API ──► Postgres
   ▲                  │
   └────WebSocket─────┤◄── simulator (one ball every 2.5 s)
                      └──► LLM (Groq, then Gemini)
```

## Data model
| Table | Key fields |
|---|---|
| users | id, email (unique), password_hash, name, role, token_version |
| matches | id, team_a, team_b, status |
| balls | (match_id, seq) primary key, game, innings, over_no, ball_no, batter, bowler, runs, extras, wicket, commentary |
| predictions | user_id, match_id, game, innings, over_no (unique together), bucket, points |
| chat_messages | id, match_id, user_id, text, created_at |
| ai_cache | key, text |
| push_subscriptions | endpoint, user_id, data |

## Reconnect and replay
Every ball has an increasing `seq` and is saved before it is broadcast. Recent balls are also held in memory.
A client connects with `since=<last seq>`. The server sends the missed balls and the client is in the broadcast set
with no `await` in between, so Node cannot slip a live ball into the middle. Order holds, with no gaps.

## Grounded AI
- Ask: rules (or the LLM as a classifier) pick one of a fixed list of queries. Code computes and words the answer, so the model never writes a number. Anything else is refused.
- Commentary: the model sees only ball data. Lines containing digits are rejected. A template line is used until the AI line exists.
- The demo script repeats, so each line is generated once and cached. This fits free LLM quotas.
- Summaries: code computes the facts and highlights; the model adds one sentence with no digits.
- These checks limit numeric mistakes; they cannot prove every adjective in the commentary.

## Security
bcrypt password hashes, JWT, role read from the database, input validation, parameterised SQL,
rate limits on auth, chat and ask. The admin account comes from environment variables.

## Moderation
Word filter first, then the LLM. If the LLM is unavailable, only the word filter applies.

## Several servers
With `REDIS_URL` set, every message is published to Redis and each server forwards it to its own clients and copies balls into memory.
A 10 second lease picks the one server that runs the simulator; if it dies, another takes over and reloads from the database.
The database primary key on (match, seq) stops two servers storing the same ball.
Pub/sub does not redeliver: a server that loses Redis briefly would miss messages, so Redis Streams would be the next step.

## Predictions
An over is open only before its first ball. The server decides this from stored balls, and a unique constraint stops double picks.
Over 1 of the next match opens during the chase. Unscored finished overs are scored again after a restart.

## At 100,000 fans
One server breaks first: open sockets, memory and sending each ball 100,000 times. Add WebSocket servers behind a load balancer
using the Redis mode above. Then: every client refetching state on each ball (send it in the ball message or cache it at a CDN),
leaderboard queries, and in-memory rate limits, which should move to Redis. Push alerts would need a job queue.
