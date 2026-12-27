import { useState, type FormEvent } from "react";
import { api, type User } from "./api";

export default function Auth({ onUser }: { onUser: (u: User) => void }) {
  const [signup, setSignup] = useState(true);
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
      <h2>{signup ? "Join the match" : "Welcome back"}</h2>
      <p className="muted">Predict overs, chat with fans and ask about the game.</p>
      {signup && <label>Name<input name="name" required maxLength={40} autoComplete="nickname" /></label>}
      <label>Email<input name="email" type="email" required autoComplete="email" /></label>
      <label>Password<input name="password" type="password" required minLength={6} autoComplete={signup ? "new-password" : "current-password"} /></label>
      {error && <p role="alert" className="error">{error}</p>}
      <button disabled={busy}>{busy ? "Please wait…" : signup ? "Sign up" : "Log in"}</button>
      <button type="button" className="link" onClick={() => { setSignup(!signup); setError(""); }}>{signup ? "I already have an account" : "New here? Sign up"}</button>
    </form>
  );
}
