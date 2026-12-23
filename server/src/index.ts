import express from "express";
import { createServer } from "node:http";
import path from "node:path";
import { db } from "./db.js";

const app = express();
app.use(express.json());

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.get("/api/matches", async (_req, res) => {
  const { rows } = await db.query("select * from matches");
  res.json({ matches: rows });
});

// serve the built React app from the same server
const clientDir = path.join(import.meta.dirname, "../../client/dist");
app.use(express.static(clientDir));
app.use((req, res, next) => {
  if (req.method !== "GET" || req.path.startsWith("/api")) return next();
  res.sendFile(path.join(clientDir, "index.html"));
});

const server = createServer(app); // WebSockets will attach here later
const port = Number(process.env.PORT) || 3000;
server.listen(port, () => console.log(`Server on port ${port}`));