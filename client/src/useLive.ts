import { useEffect, useRef, useState } from "react";
import { api, type Ball, type State } from "./api";

type Chat = { id: number; name: string; text: string };
type Leader = { userId: number; name: string; points: number };

// Loads the match, then stays connected. On reconnect it asks only for balls after the last one seen.
export function useLive() {
  const [state, setState] = useState<State | null>(null);
  const [balls, setBalls] = useState<Ball[]>([]);
  const [chat, setChat] = useState<Chat[]>([]);
  const [leaders, setLeaders] = useState<Leader[]>([]);
  const [online, setOnline] = useState(false);
  const [error, setError] = useState("");
  const lastSeq = useRef<number | null>(null);

  useEffect(() => {
    let ws: WebSocket | undefined, retry: number | undefined, stopped = false;
    const refresh = () => api<State>("/matches/demo/state").then((s) => { setState(s); setError(""); return s; });
    const loadLeaders = () => api<{ leaderboard: Leader[] }>("/matches/demo/leaderboard").then((d) => setLeaders(d.leaderboard)).catch(() => {});
    const addChat = (list: Chat[]) => setChat((old) => [...new Map([...old, ...list].map((m) => [m.id, m])).values()].sort((a, b) => a.id - b.id).slice(-50));

    async function connect() {
      try {
        const s = await refresh();
        lastSeq.current ??= s.gameStartSeq - 1;
        api<{ messages: Chat[] }>("/matches/demo/chat").then((d) => addChat(d.messages)).catch(() => {});
        loadLeaders();
      } catch {
        setError("Can't reach the match. Retrying…");
        if (!stopped) retry = setTimeout(connect, 2000);
        return;
      }
      if (stopped) return;
      const proto = location.protocol === "https:" ? "wss" : "ws";
      ws = new WebSocket(`${proto}://${location.host}/ws?matchId=demo&since=${lastSeq.current}`);
      ws.onopen = () => setOnline(true);
      ws.onclose = () => { setOnline(false); if (!stopped) retry = setTimeout(connect, 1500); };
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data);
        if (m.type === "ball") {
          if (m.seq <= (lastSeq.current ?? 0)) return;
          lastSeq.current = m.seq;
          setBalls((old) => [m, ...old.filter((b) => b.game === m.game)].slice(0, 60));
          refresh().catch(() => {});
        } else if (m.type === "chat") addChat([m]);
        else if (m.type === "leaderboard") loadLeaders();
      };
    }
    connect();
    return () => { stopped = true; clearTimeout(retry); ws?.close(); };
  }, []);

  return { state, balls, chat, leaders, online, error };
}
