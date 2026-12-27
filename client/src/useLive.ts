import { useEffect, useRef, useState } from "react";
import { api, type Ball, type State } from "./api";

type Chat = { id: number; name: string; text: string };
type Leader = { userId: number; name: string; points: number; correct: number };

// Loads the match, then stays connected. On reconnect it asks only for balls after the last one seen.
export function useLive() {
  const [state, setState] = useState<State | null>(null);
  const [chat, setChat] = useState<Chat[]>([]);
  const [leaders, setLeaders] = useState<Leader[]>([]);
  const [online, setOnline] = useState(false);
  const [viewers, setViewers] = useState(0);
  const [flash, setFlash] = useState<Ball | null>(null);
  const [scored, setScored] = useState(0); // changes whenever an over is scored
  const [error, setError] = useState("");
  const lastSeq = useRef<number | null>(null);

  useEffect(() => {
    let ws: WebSocket | undefined, retry: number | undefined, clear: number | undefined, pending: number | undefined, quiet: number | undefined, stopped = false;
    const apply = (s: State) => setState((old) => (old && s.seq < old.seq ? old : s));
    const refresh = () => api<State>("/matches/demo/state").then((s) => { apply(s); setError(""); return s; });
    // several messages can arrive together on replay: fetch once for all of them
    const refreshSoon = () => { pending ??= window.setTimeout(() => { pending = undefined; refresh().catch(() => {}); }, 100); };
    const loadLeaders = () => api<{ leaderboard: Leader[] }>("/matches/demo/leaderboard").then((d) => setLeaders(d.leaderboard)).catch(() => {});
    const addChat = (list: Chat[]) => setChat((old) => [...new Map([...old, ...list].map((m) => [m.id, m])).values()].sort((a, b) => a.id - b.id).slice(-50));

    async function connect() {
      try {
        const s = await refresh();
        lastSeq.current ??= s.seq;
        api<{ messages: Chat[] }>("/matches/demo/chat").then((d) => addChat(d.messages)).catch(() => {});
        loadLeaders();
      } catch {
        setError("Can't reach the match. Retrying…");
        if (!stopped) retry = window.setTimeout(connect, 2000);
        return;
      }
      if (stopped) return;
      const proto = location.protocol === "https:" ? "wss" : "ws";
      ws = new WebSocket(`${proto}://${location.host}/ws?matchId=demo&since=${lastSeq.current}`);
      const socket = ws;
      const lost = () => {
        socket.onclose = socket.onmessage = null;
        socket.close();
        clearTimeout(quiet);
        setOnline(false);
        if (!stopped) retry = window.setTimeout(connect, 1500);
      };
      // a dropped mobile network can leave a socket "open" for minutes: balls come every few seconds, so silence means dead
      const watch = () => { clearTimeout(quiet); quiet = window.setTimeout(lost, 10_000); };
      watch();
      socket.onopen = () => setOnline(true);
      socket.onclose = lost;
      socket.onmessage = (e) => {
        watch();
        const m = JSON.parse(e.data);
        if (m.type === "ball") {
          if (m.seq <= (lastSeq.current ?? 0)) return;
          const next = m.seq === (lastSeq.current ?? 0) + 1;
          lastSeq.current = m.seq;
          if (m.wicket || m.runsBat === 6) {
            setFlash(m);
            clearTimeout(clear);
            clear = window.setTimeout(() => setFlash(null), 2000);
          }
          if (!next || !m.live || m.index === 0) refreshSoon();
          else setState((s) => {
            if (!s || s.seq >= m.seq) return s;
            const innings = s.scorecard.innings.map((x, i) => (i === m.innings - 1 ? m.live.inn : x));
            return { ...s, seq: m.seq, openOvers: m.live.openOvers, recent: [m, ...s.recent].slice(0, 60),
              scorecard: { current: m.innings, target: m.live.target, innings } };
          });
        } else if (m.type === "commentary") {
          setState((s) => s && { ...s, recent: s.recent.map((b) => (b.seq === m.seq ? { ...b, commentary: m.text, ai: true } : b)) });
        } else if (m.type === "summary") refreshSoon();
        else if (m.type === "chat") addChat([m]);
        else if (m.type === "viewers") setViewers(m.count);
        else if (m.type === "leaderboard") { loadLeaders(); setScored((n) => n + 1); }
      };
    }
    connect();
    return () => { stopped = true; clearTimeout(retry); clearTimeout(clear); clearTimeout(pending); clearTimeout(quiet); ws?.close(); };
  }, []);

  return { state, chat, leaders, online, viewers, flash, scored, error };
}
