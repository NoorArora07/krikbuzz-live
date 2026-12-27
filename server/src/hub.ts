// WebSocket fan-out. Balls are also held in memory, so replay is instant and in order.
import type { Server } from "node:http";
import { WebSocketServer, WebSocket } from "ws";

type Client = WebSocket & { matchId?: string; alive?: boolean };

export function createHub(server: Server, missed: (matchId: string, since: number) => object[]) {
  const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 1024 });

  const send = (ws: Client, data: string) => {
    if (ws.readyState !== WebSocket.OPEN) return;
    if (ws.bufferedAmount > 2_000_000) return ws.terminate(); // too slow: it can reconnect and replay
    ws.send(data);
  };

  wss.on("connection", (ws: Client, req) => {
    const params = new URL(req.url ?? "", "http://x").searchParams;
    ws.matchId = params.get("matchId") ?? "demo";
    ws.alive = true;
    ws.on("pong", () => (ws.alive = true));
    ws.on("error", () => ws.terminate());
    // No await between this replay and the next broadcast (Node is single threaded),
    // so missed balls always arrive before live ones, with no gap and no duplicate.
    const since = params.get("since");
    if (since !== null) for (const ball of missed(ws.matchId, Number(since) || 0)) send(ws, JSON.stringify(ball));
  });

  setInterval(() => {
    for (const ws of wss.clients as Set<Client>) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false;
      ws.ping();
    }
  }, 30_000).unref();

  // tell everyone how many fans are watching this server
  setInterval(() => {
    for (const ws of wss.clients as Set<Client>) send(ws, JSON.stringify({ type: "viewers", count: wss.clients.size }));
  }, 5_000).unref();

  return (matchId: string, msg: object) => {
    const data = JSON.stringify(msg); // once per message, not once per fan
    for (const ws of wss.clients as Set<Client>) if (ws.matchId === matchId) send(ws, data);
  };
}
