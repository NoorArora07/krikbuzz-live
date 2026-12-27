// Run against a live server: npm run contract -- https://your-app.onrender.com
import assert from "node:assert/strict";
const base = process.argv[2] ?? "http://localhost:3000";
const api = async (path: string, body?: object, token?: string) => {
  const res = await fetch(base + "/api" + path, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, data: (await res.json()) as any };
};
const check = (name: string, ok: unknown) => { assert.ok(ok, name); console.log("ok -", name); };

check("health", (await api("/health")).data.status === "ok");
const email = `t${Date.now()}@example.com`;
const signup = await api("/auth/signup", { email, password: "secret123", name: "Tester" });
check("signup", signup.data.token && signup.data.user.role === "fan");
check("login", (await api("/auth/login", { email, password: "secret123" })).data.token);
check("matches", (await api("/matches")).status === 200);
const balls = (await api("/matches/demo/balls?since=0")).data.balls;
check("balls increase", balls.every((b: any, i: number) => i === 0 || b.seq > balls[i - 1].seq));
const token = signup.data.token;
check("fan cannot simulate", (await api("/matches/demo/simulate", {}, token)).status === 403);
check("no token is 401", (await api("/matches/demo/chat", { text: "hi" })).status === 401);
const [open] = (await api("/matches/demo/state")).data.openOvers;
if (open) {
  check("prediction saved", (await api("/matches/demo/predictions", { ...open, bucket: "6-10" }, token)).status === 201);
  check("no double prediction", (await api("/matches/demo/predictions", { ...open, bucket: "0-5" }, token)).status === 409);
}
check("leaderboard", Array.isArray((await api("/matches/demo/leaderboard")).data.leaderboard));
check("abuse is 422", (await api("/matches/demo/chat", { text: "you bastard" }, token)).status === 422);
check("ask", (await api("/matches/demo/ask", { question: "who is the top scorer?" }, token)).data.answer);
const codes = [];
for (let i = 0; i < 6; i++) codes.push((await api("/matches/demo/chat", { text: "go team " + i }, token)).status);
check("chat rate limit", codes.includes(429));
