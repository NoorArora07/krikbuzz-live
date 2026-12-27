export type User = { name: string; role: string };
export type Ball = {
  seq: number; game: number; innings: number; over: number; ball: number; batter: string; bowler: string;
  runs: number; runsBat: number; wicket: string | null; extraType: string | null; commentary: string; ai?: boolean;
};
export type Innings = {
  runs: number; wickets: number; legal: number; overs: string; runRate: number; overRuns: Record<string, number>;
  batters: Record<string, { runs: number; balls: number; fours: number; sixes: number; out: boolean }>;
  bowlers: Record<string, { legal: number; runs: number; wickets: number }>;
};
export type State = {
  teams: string[]; game: number; seq: number; gameStartSeq: number; result: string | null; summaries: string[];
  previous: { result: string; summaries: string[] } | null; recent: Ball[];
  scorecard: { current: number; target: number | null; innings: Innings[] };
  openOvers: { game: number; innings: number; over: number }[];
};

export async function api<T>(path: string, body?: object): Promise<T> {
  const token = localStorage.getItem("token");
  const res = await fetch("/api" + path, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token && !path.startsWith("/auth/")) {
    localStorage.clear();
    dispatchEvent(new Event("signed-out"));
  }
  if (!res.ok) throw new Error(data.error ?? "Request failed");
  return data as T;
}

// ask the browser to allow wicket alerts, then register this device
export async function enableAlerts() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) throw new Error("This browser doesn't support alerts");
  if ((await Notification.requestPermission()) !== "granted") throw new Error("Alerts are blocked in your browser settings");
  const { key } = await api<{ key: string }>("/push/key");
  const bytes = Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
  await api("/push/subscribe", sub.toJSON());
}
