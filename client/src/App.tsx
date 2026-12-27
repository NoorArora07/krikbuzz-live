import { useState, type FormEvent } from "react";
import { api, type State, type User } from "./api";
import { useLive } from "./useLive";

const TEAMS = ["Mumbai", "Chennai"];
const TABS = ["Live", "Scorecard", "Predict", "Chat", "Ask"] as const;

function Auth({ onUser }: { onUser: (u: User) => void }) {
  const [signup, setSignup] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const d = await api<{ token: string; user: User }>(`/auth/${signup ? "signup" : "login"}`, Object.fromEntries(new FormData(e.currentTarget)));
      localStorage.setItem("token", d.token);
      localStorage.setItem("user", JSON.stringify(d.user));
      onUser(d.user);
    } catch (err) { setError((err as Error).message); }
    setBusy(false);
  }
  return (
    <form onSubmit={submit} className="card stack">
      <h2>{signup ? "Create account" : "Log in to play and chat"}</h2>
      {signup && <label>Name<input name="name" required maxLength={40} /></label>}
      <label>Email<input name="email" type="email" required autoComplete="email" /></label>
      <label>Password<input name="password" type="password" required minLength={6} autoComplete={signup ? "new-password" : "current-password"} /></label>
      {error && <p role="alert" className="error">{error}</p>}
      <button disabled={busy}>{busy ? "Please wait…" : signup ? "Sign up" : "Log in"}</button>
      <button type="button" className="link" onClick={() => setSignup(!signup)}>{signup ? "I have an account" : "New here? Sign up"}</button>
    </form>
  );
}

function Scorecard({ state }: { state: State }) {
  return <>{state.scorecard.innings.map((inn, i) => inn.overs === "0.0" ? null : (
    <section key={i} className="card">
      <h2>{TEAMS[i]} {inn.runs}/{inn.wickets} ({inn.overs})</h2>
      <table><thead><tr><th>Batter</th><th>R</th><th>B</th><th>4s</th><th>6s</th></tr></thead>
        <tbody>{Object.entries(inn.batters).map(([n, b]) => <tr key={n}><td>{n}{b.out ? "" : " *"}</td><td>{b.runs}</td><td>{b.balls}</td><td>{b.fours}</td><td>{b.sixes}</td></tr>)}</tbody></table>
      <table><thead><tr><th>Bowler</th><th>O</th><th>R</th><th>W</th></tr></thead>
        <tbody>{Object.entries(inn.bowlers).map(([n, b]) => <tr key={n}><td>{n}</td><td>{Math.floor(b.legal / 6)}.{b.legal % 6}</td><td>{b.runs}</td><td>{b.wickets}</td></tr>)}</tbody></table>
    </section>
  ))}</>;
}

export default function App() {
  const { state, balls, chat, leaders, online, error } = useLive();
  const [tab, setTab] = useState<(typeof TABS)[number]>("Live");
  const [user, setUser] = useState<User | null>(() => JSON.parse(localStorage.getItem("user") ?? "null"));
  const [note, setNote] = useState("");
  const [answer, setAnswer] = useState("");
  const [question, setQuestion] = useState("");

  const logout = () => { localStorage.clear(); setUser(null); };
  const act = async (fn: () => Promise<unknown>) => {
    setNote("");
    try { await fn(); } catch (e) { setNote((e as Error).message); }
  };
  const ask = (q: string) => act(async () => {
    setAnswer("Thinking…");
    try { setAnswer((await api<{ answer: string }>("/matches/demo/ask", { question: q })).answer); }
    catch (e) { setAnswer(""); throw e; }
  });
  const speak = () => {
    const Rec = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
    if (!Rec) return setNote("Voice input isn't supported in this browser");
    const rec = new Rec();
    rec.lang = "en-IN";
    rec.onresult = (e: any) => { const q = e.results[0][0].transcript; setQuestion(q); ask(q); };
    rec.start();
  };
  async function sendChat(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const text = String(new FormData(form).get("text"));
    act(async () => { await api("/matches/demo/chat", { text }); form.reset(); });
  }

  const card = state?.scorecard;
  const inn = card?.innings[card.current - 1];

  return (
    <main>
      <header>
        <h1>Krikbuzz Live</h1>
        <span role="status">{online ? "● Live" : "○ Reconnecting"}</span>
        {user && <button className="link" onClick={logout}>Log out {user.name}</button>}
      </header>
      {error && <p role="alert" className="error">{error}</p>}
      {!state || !card || !inn ? <p>Loading match…</p> : (
        <section className="score" aria-live="polite">
          <p>{TEAMS[card.current - 1]} · innings {card.current}</p>
          <strong>{inn.runs}/{inn.wickets}</strong>
          <p>{inn.overs} overs · run rate {inn.runRate}{card.target ? ` · target ${card.target}` : ""}</p>
        </section>
      )}
      <nav aria-label="Sections">{TABS.map((t) => <button key={t} aria-current={tab === t ? "page" : undefined} onClick={() => { setTab(t); setNote(""); }}>{t}</button>)}</nav>
      {note && <p role="alert" className="error">{note}</p>}

      {tab === "Live" && <>
        {state?.summaries.map((s, i) => s && <p key={i} className="card summary">{s}</p>)}
        {balls.length === 0 ? <p>Waiting for the first ball…</p> : (
          <ol className="feed">{balls.map((b) => (
            <li key={b.seq}><span className={b.wicket ? "dot out" : b.runs >= 4 ? "dot big" : "dot"}>{b.wicket ? "W" : b.runs}</span>
              <span><small>{b.innings === 2 ? "2nd " : ""}{b.over - 1}.{b.ball}</small> {b.commentary}</span></li>
          ))}</ol>
        )}
      </>}

      {tab === "Scorecard" && (state ? <Scorecard state={state} /> : <p>Loading…</p>)}

      {tab === "Predict" && <>
        {!user ? <Auth onUser={setUser} /> : state?.openOvers.length ? state.openOvers.map((o) => (
          <section key={o.innings + "-" + o.over} className="card">
            <h2>Runs in innings {o.innings}, over {o.over}?</h2>
            <div className="row">{["0-5", "6-10", "11+"].map((bucket) => (
              <button key={bucket} onClick={() => act(async () => { await api("/matches/demo/predictions", { ...o, bucket }); setNote(`Locked in ${bucket} for over ${o.over}`); })}>{bucket}</button>
            ))}</div>
          </section>
        )) : <p>No over is open for predictions right now.</p>}
        <section className="card"><h2>Leaderboard</h2>
          {leaders.length === 0 ? <p>No predictions yet.</p> : <ol>{leaders.map((l) => <li key={l.userId}>{l.name}: <b>{l.points}</b></li>)}</ol>}
        </section>
      </>}

      {tab === "Chat" && <>
        <ul className="chat card" aria-live="polite">{chat.length === 0 ? <li>Say the first word.</li> : chat.map((m) => <li key={m.id}><b>{m.name}</b> {m.text}</li>)}</ul>
        {!user ? <Auth onUser={setUser} /> : (
          <form onSubmit={sendChat} className="row">
            <input name="text" aria-label="Message" placeholder="Message" maxLength={200} required />
            <button>Send</button>
          </form>
        )}
      </>}

      {tab === "Ask" && (!user ? <Auth onUser={setUser} /> : <section className="card stack">
        <form className="row" onSubmit={(e) => { e.preventDefault(); ask(question); }}>
          <input aria-label="Your question" placeholder="Who is the top scorer?" value={question} onChange={(e) => setQuestion(e.target.value)} maxLength={200} required />
          <button>Ask</button>
          <button type="button" onClick={speak} aria-label="Ask by voice">🎤</button>
        </form>
        <p aria-live="polite">{answer}</p>
      </section>)}
    </main>
  );
}
