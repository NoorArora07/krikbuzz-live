import { createServer } from "node:http";
import { migrate } from "./db.js";
import { createApp, ensureAdmin } from "./app.js";
import { createHub } from "./hub.js";
import { ballsSince, MATCH, startMatch } from "./match.js";
import { initPush } from "./push.js";

const server = createServer();
await migrate();
await ensureAdmin();
await initPush();
const broadcast = createHub(server, (id, since) => (id === MATCH ? ballsSince(since) : []));
server.on("request", createApp(broadcast));
await startMatch(broadcast);

const port = Number(process.env.PORT) || 3000;
server.listen(port, () => console.log(`Server on port ${port}`));
