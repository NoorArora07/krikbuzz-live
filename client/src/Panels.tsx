import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, type State, type User } from "./api";
import { Dot } from "./Score";
import type { useLive } from "./useLive";

type Live = ReturnType<typeof useLive>;
type Note = (text: string) => void;

export function Feed({ state }: { state: State }) {
  return <>
    {state.summaries.map((s, i) => <p key={i} className="card summary">{s}</p>)}
    {state.previous && state.summaries.length === 0 && (
      <details className="card summary">
        <summary>Last match: {state.previous.result}</summary>
        {state.previous.summaries.map((s, i) => <p key={i}>{s}</p>)}
      </details>
    )}
    {state.recent.length === 0 ? <p className="card">Waiting for the first ball…</p> : (
      <ol className="feed">{state.recent.map((b) => (
        <li key={b.seq} className={b.wicket ? "wicket" : ""}>
          <Dot b={b} />
          <span><small>{state.teams[b.innings - 1]} · over {b.over}, ball {b.ball}{b.ai && <em className="ai">AI</em>}</small>{b.commentary}</span>
        </li>
      ))}</ol>
    )}
  </>;
}

type Mine = { game: number; innings: number; over: number; bucket: string; points: number | null };

export function Predict({ live, state, note }: { live: Live; state: State; note: Note }) {
  const [mine, setMine] = useState<Mine[]>([]);
  const [busy, setBusy] = useState(false);
  const load = () => api<{ predictions: Mine[] }>("/matches/demo/predictions/me").then((d) => setMine(d.predictions)).catch(() => {});
  useEffect(() => { load(); }, [live.scored]);

  async function pick(o: { innings: number; over: number }, bucket: string) {
    setBusy(true);
    try { await api("/matches/demo/predictions", { innings: o.innings, over: o.over, bucket }); note(""); await load(); }
    catch (e) { note((e as Error).message); }
    setBusy(false);
  }

  return <>
    {state.openOvers.map((o) => {
      const chosen = mine.find((m) => m.game === o.game && m.innings === o.innings && m.over === o.over);
      return (
        <section key={`${o.game}-${o.innings}-${o.over}`} className="card">
          <h2>How many runs in over {o.over}?</h2>
          <p className="muted">{o.game > state.game ? "Next match" : state.teams[o.innings - 1]} · locks when the over starts · 10 points exact, 3 if close</p>
          <div className="row">{["0-5", "6-10", "11+"].map((bucket) => (
            <button key={bucket} className="choice" aria-pressed={chosen?.bucket === bucket} disabled={busy || !!chosen} onClick={() => pick(o, bucket)}>{bucket}</button>
          ))}</div>
          {chosen && <p role="status">Locked in: {chosen.bucket}</p>}
        </section>
      );
    })}
    {mine.length > 0 && (
      <section className="card"><h2>Your picks</h2>
        <ul className="plain">{mine.map((m) => (
          <li key={`${m.game}-${m.innings}-${m.over}`}><span>{state.teams[m.innings - 1]} over {m.over}: {m.bucket}</span><b>{m.points === null ? "pending" : `+${m.points}`}</b></li>
        ))}</ul>
      </section>
    )}
  </>;
}

export function Leaders({ live }: { live: Live }) {
  return (
    <section className="card"><h2>Leaderboard</h2>
      {live.leaders.length === 0 ? <p>No predictions yet. Be the first.</p> : (
        <ol className="plain">{live.leaders.map((l, i) => <li key={l.userId}><span>{i + 1}. {l.name}</span><span><small>{l.correct} exact · </small><b>{l.points}</b></span></li>)}</ol>
      )}
    </section>
  );
}

export function Chat({ live, user, note }: { live: Live; user: User | null; note: Note }) {
  const list = useRef<HTMLUListElement>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }); }, [live.chat]);
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true);
    try { await api("/matches/demo/chat", { text: new FormData(form).get("text") }); form.reset(); note(""); }
    catch (err) { note((err as Error).message); }
    setBusy(false);
  }
  return <>
    <ul ref={list} className="chat card" role="log" aria-label="Fan chat">
      {live.chat.length === 0 ? <li>No messages yet. Say the first word.</li> : live.chat.map((m) => <li key={m.id} className={m.name === user?.name ? "me" : ""}><b>{m.name}</b>{m.text}</li>)}
    </ul>
    {user && (
      <form onSubmit={send} className="row">
        <input name="text" aria-label="Message" placeholder="Cheer for your team" maxLength={200} required autoComplete="off" />
        <button disabled={busy}>Send</button>
      </form>
    )}
  </>;
}

const SUGGESTIONS = ["What is the score?", "Who is the top scorer?", "Top wicket taker?", "Runs in last over?", "Who got out last?"];

export function Ask({ note }: { note: Note }) {
  const [question, setQuestion] = useState("");
  const [log, setLog] = useState<{ q: string; a: string }[]>([]);
  const [busy, setBusy] = useState(false);
  async function ask(q: string) {
    setBusy(true); note("");
    try {
      const { answer } = await api<{ answer: string }>("/matches/demo/ask", { question: q });
      setLog((old) => [{ q, a: answer }, ...old].slice(0, 10));
      setQuestion("");
    } catch (e) { note((e as Error).message); }
    setBusy(false);
  }
  const speak = () => {
    const Rec = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
    if (!Rec) return note("Voice input isn't supported in this browser. Try Chrome.");
    const rec = new Rec();
    rec.lang = "en-IN";
    rec.onresult = (e: any) => ask(e.results[0][0].transcript);
    rec.onerror = () => note("Didn't catch that. Check the microphone permission.");
    rec.start();
    note("Listening…");
  };
  return (
    <section className="card stack">
      <h2>Ask the match</h2>
      <div className="chips">{SUGGESTIONS.map((s) => <button key={s} className="chip" disabled={busy} onClick={() => ask(s)}>{s}</button>)}</div>
      <form className="row" onSubmit={(e) => { e.preventDefault(); ask(question); }}>
        <input aria-label="Your question" placeholder="Ask about this match" value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={200} required />
        <button disabled={busy}>Ask</button>
        <button type="button" onClick={speak} disabled={busy} aria-label="Ask by voice">🎤</button>
      </form>
      <div aria-live="polite">{log.map((x, i) => <div key={log.length - i} className="qa"><small>{x.q}</small><p>{x.a}</p></div>)}</div>
      <p className="muted">Answers are calculated from the ball-by-ball data.</p>
    </section>
  );
}
