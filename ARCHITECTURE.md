# Architecture

```
Browser ──HTTP──► Express API ──► Postgres
   ▲                  │
   └────WebSocket─────┤◄── simulator (one ball every 2.5 s)
                      └──► LLM (Groq, then Gemini)
```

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

## At 100,000 fans
The single server breaks first: open sockets, memory and the cost of sending each ball 100,000 times.
Next steps: several WebSocket servers subscribed to Redis pub/sub, one separate simulator, replay served from
Redis, a CDN for the web app, and cached leaderboard and state responses (each client currently refetches state on every ball).
The in-memory rate limits and prediction lock would also need to move to shared storage.
