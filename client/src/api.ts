export type User = { name: string; role: string };
export type Ball = { seq: number; game: number; innings: number; over: number; ball: number; runs: number; wicket: string | null; commentary: string };
export type Innings = {
  runs: number; wickets: number; overs: string; runRate: number;
  batters: Record<string, { runs: number; balls: number; fours: number; sixes: number; out: boolean }>;
  bowlers: Record<string, { legal: number; runs: number; wickets: number }>;
};
export type State = {
  game: number; gameStartSeq: number; summaries: (string | undefined)[];
  scorecard: { current: number; target: number | null; innings: Innings[] };
  openOvers: { innings: number; over: number }[];
};

export async function api<T>(path: string, body?: object): Promise<T> {
  const token = localStorage.getItem("token");
  const res = await fetch("/api" + path, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Request failed");
  return data as T;
}
