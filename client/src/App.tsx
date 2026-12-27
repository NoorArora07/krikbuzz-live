import { useEffect, useState, type KeyboardEvent } from "react";
import { api, enableAlerts, type User } from "./api";
import Auth from "./Auth";
import { Ask, Chat, Feed, Leaders, Predict } from "./Panels";
import { Hero, Scorecard } from "./Score";
import { useLive } from "./useLive";

const TABS = ["Live", "Scorecard", "Predict", "Chat", "Ask"] as const;
type Tab = (typeof TABS)[number];

export default function App() {
  const live = useLive();
  const { state } = live;
  const [tab, setTab] = useState<Tab>("Live");
  const [user, setUser] = useState<User | null>(() => JSON.parse(localStorage.getItem("user") ?? "null"));
  const [note, setNote] = useState("");

  useEffect(() => {
    const out = () => setUser(null);
    addEventListener("signed-out", out);
    return () => removeEventListener("signed-out", out);
  }, []);

  const logout = async () => {
    await api("/auth/logout", {}).catch(() => {});
    localStorage.clear();
    setUser(null);
  };
  const run = (fn: () => Promise<unknown>, done: string) => fn().then(() => setNote(done), (e) => setNote(e.message));
  const open = (t: Tab) => { setTab(t); setNote(""); };
  // left and right arrows move between tabs
  const arrows = (e: KeyboardEvent) => {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    const next = TABS[(TABS.indexOf(tab) + step + TABS.length) % TABS.length];
    open(next);
    document.getElementById(`tab-${next}`)?.focus();
  };

  return (
    <main>
      <a href="#panel" className="skip">Skip to content</a>
      <header>
        <h1>🏏 Krikbuzz Live</h1>
        <span role="status" className={live.online ? "pill on" : "pill"}>{live.online ? `Live${live.viewers ? ` · ${live.viewers} watching` : ""}` : "Reconnecting…"}</span>
      </header>
      {user && (
        <div className="userbar">
          <span>Hi, {user.name}</span>
          <button className="link" onClick={() => run(enableAlerts, "Wicket alerts are on")}>Wicket alerts</button>
          {user.role === "admin" && <button className="link" onClick={() => run(() => api("/matches/demo/simulate", {}), "Ball bowled")}>Bowl a ball</button>}
          <button className="link" onClick={logout}>Log out</button>
        </div>
      )}
      {live.error && <p role="alert" className="error card">{live.error}</p>}
      {state ? <Hero state={state} /> : <div className="hero skeleton" aria-busy="true">Loading match…</div>}
      {live.flash && <div className={live.flash.wicket ? "flash out" : "flash"} role="status">{live.flash.wicket ? `WICKET! ${live.flash.batter}` : `SIX! ${live.flash.batter}`}</div>}

      <div role="tablist" aria-label="Sections" onKeyDown={arrows}>
        {TABS.map((t) => <button key={t} id={`tab-${t}`} role="tab" aria-selected={tab === t} aria-controls="panel" tabIndex={tab === t ? 0 : -1} onClick={() => open(t)}>{t}</button>)}
      </div>
      {note && <p role="status" className="note">{note}</p>}

      <div id="panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {!state ? null : tab === "Live" ? <Feed state={state} />
          : tab === "Scorecard" ? <Scorecard state={state} />
          : tab === "Predict" ? <>{user ? <Predict live={live} state={state} note={setNote} /> : <Auth onUser={setUser} />}<Leaders live={live} /></>
          : tab === "Chat" ? <><Chat live={live} user={user} note={setNote} />{!user && <Auth onUser={setUser} />}</>
          : user ? <Ask note={setNote} /> : <Auth onUser={setUser} />}
      </div>
    </main>
  );
}
