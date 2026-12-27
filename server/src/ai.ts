// Tries Groq, then Gemini. Returns null on any failure so the app never depends on an LLM.
async function call(url: string, key: string, body: object, timeoutMs: number): Promise<string | null> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) { console.warn("llm", res.status, (await res.text()).slice(0, 200)); return null; }
    const data: any = await res.json();
    return data.choices?.[0]?.message?.content?.trim() || null;
  } catch (e) {
    console.warn("llm", (e as Error).message);
    return null;
  }
}

export async function llm(system: string, user: string, opts: { model?: string; timeoutMs?: number } = {}) {
  const messages = [{ role: "system", content: system }, { role: "user", content: user }];
  const timeout = opts.timeoutMs ?? 4000;
  const { GROQ_API_KEY, GEMINI_API_KEY } = process.env;
  if (GROQ_API_KEY) {
    const out = await call("https://api.groq.com/openai/v1/chat/completions", GROQ_API_KEY,
      { model: opts.model ?? "openai/gpt-oss-120b", messages, reasoning_effort: "low" }, timeout);
    if (out) return out;
  }
  if (GEMINI_API_KEY) {
    return call("https://generativelanguage.googleapis.com/v1beta/openai/chat/completions", GEMINI_API_KEY,
      { model: process.env.GEMINI_MODEL ?? "gemini-flash-latest", messages }, timeout);
  }
  return null;
}
