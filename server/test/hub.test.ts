// Real WebSocket server, no database: checks replay order and fan-out
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import WebSocket from "ws";
import { createHub } from "../src/hub.js";

test("a reconnecting fan gets missed balls first, then live ones, to every client", async () => {
  const stored = [1, 2, 3, 4].map((seq) => ({ type: "ball", seq }));
  const server = createServer();
  const broadcast = createHub(server, (_id, since) => stored.filter((b) => b.seq > since));
  await new Promise<void>((r) => server.listen(0, r));
  const url = `ws://localhost:${(server.address() as AddressInfo).port}/ws?matchId=demo&since=2`;
  const clients = await Promise.all(Array.from({ length: 50 }, () => new Promise<{ ws: WebSocket; got: number[] }>((resolve) => {
    const ws = new WebSocket(url), got: number[] = [];
    ws.on("message", (m) => got.push(JSON.parse(String(m)).seq));
    ws.on("open", () => resolve({ ws, got }));
  })));
  broadcast("demo", { type: "ball", seq: 5 });
  await new Promise((r) => setTimeout(r, 300));
  for (const c of clients) assert.deepEqual(c.got, [3, 4, 5]);
  clients.forEach((c) => c.ws.close());
  server.close();
});
