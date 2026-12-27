// 50 fans at once: npm run load -- https://your-app.onrender.com
import WebSocket from "ws";
const base = (process.argv[2] ?? "http://localhost:3000").replace(/^http/, "ws");
const arrivals = new Map<number, number[]>();
const sockets = Array.from({ length: 50 }, () => {
  const ws = new WebSocket(`${base}/ws?matchId=demo`);
  ws.on("message", (raw) => {
    const m = JSON.parse(String(raw));
    if (m.type === "ball") arrivals.set(m.seq, [...(arrivals.get(m.seq) ?? []), Date.now()]);
  });
  ws.on("error", (e) => console.error(e.message));
  return ws;
});
setTimeout(() => {
  sockets.forEach((s) => s.close());
  const full = [...arrivals.values()].slice(1, -1); // ignore the edges of the test
  const complete = full.filter((t) => t.length === 50).length;
  const spread = Math.max(...full.map((t) => Math.max(...t) - Math.min(...t)));
  console.log(`${complete}/${full.length} balls reached all 50 clients, worst spread ${spread} ms`);
  const last = Math.max(...arrivals.keys());
  const again = new WebSocket(`${base}/ws?matchId=demo&since=${last - 5}`);
  const got: number[] = [];
  again.on("message", (raw) => { const m = JSON.parse(String(raw)); if (m.type === "ball") got.push(m.seq); });
  setTimeout(() => {
    const inOrder = got[0] === last - 4 && got.every((s, i) => i === 0 || s === got[i - 1] + 1);
    console.log(`reconnect replay: ${inOrder ? "ok" : "FAILED"} (${got.join(",")})`);
    process.exit(inOrder && complete === full.length ? 0 : 1);
  }, 3000);
}, 20_000);
