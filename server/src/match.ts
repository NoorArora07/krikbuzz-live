// The live demo match: simulator, stored state, scoring and AI text.
import { db } from "./db.js";
import { llm } from "./ai.js";
import { createBus, instanceId, type Envelope } from "./bus.js";
import { notifyWicket } from "./push.js";
import {
  BUCKETS, TEAMS, bucketFor, buildScript, isGroundedLine, isInningsOver, isOverComplete, openWindows,
  pointsFor, result, scorecard, templateLine, type Ball, type Bucket,
} from "./logic.js";

export const MATCH = "demo";
const KEEP_GAMES = 3; // older loops are deleted so the free database never fills up
const script = buildScript();
const cache = new Map<string, string>();
let history: Ball[] = [];
let messages: Message[] = [];
let leader = false;
let bus: ReturnType<typeof createBus>;

const gameBalls = () => history.filter((b) => b.game === history.at(-1)?.game);
export const currentGame = () => history.at(-1)?.game ?? 1;
const publish = (msg: object) => bus.publish(MATCH, msg);

// built once when a ball is stored, so replay costs almost nothing
function toMessage(b: Ball) {
  const card = scorecard(history.filter((x) => x.game === b.game && x.seq <= b.seq));
  const { batters, bowlers, overRuns, ...score } = card.innings[b.innings - 1];
  const index = history.filter((x) => x.game === b.game && x.seq < b.seq).length;
  return { type: "ball" as const, matchId: MATCH, ...b, index, ai: cache.get(`ball:${index}`) === b.commentary, runs: b.runsBat + b.extras, score: { ...score, target: card.target } };
}
type Message = ReturnType<typeof toMessage>;

export const ballsSince = (since: number) => messages.filter((m) => m.seq > since);
export const openOvers = () => openWindows(gameBalls(), currentGame());

// summaries and result of the previous loop stay visible while the next one starts
function recap(game: number) {
  const balls = history.filter((b) => b.game === game);
  if (!balls.length) return null;
  return { game, result: result(balls, TEAMS), summaries: [1, 2].map((n) => cache.get(`summary:${n}`)).filter(Boolean) };
}

let memo: { seq: number; value: ReturnType<typeof build> } | null = null;
function build() {
  const balls = gameBalls();
  const last = balls.at(-1);
  const finished = !!last && isInningsOver(balls, 2) && last.innings === 2;
  return {
    matchId: MATCH, teams: TEAMS, game: currentGame(), seq: last?.seq ?? 0, gameStartSeq: balls[0]?.seq ?? 1,
    scorecard: scorecard(balls),
    result: finished ? result(balls, TEAMS) : null,
    summaries: [1, 2].filter((n) => last && isInningsOver(balls, n)).map((n) => cache.get(`summary:${n}`)).filter(Boolean),
    previous: recap(currentGame() - 1),
    recent: messages.filter((m) => m.game === currentGame()).slice(-60).reverse(),
    openOvers: openOvers(),
  };
}
// computed once per ball, however many fans ask
export function state() {
  const seq = history.at(-1)?.seq ?? 0;
  if (memo?.seq !== seq) memo = { seq, value: build() };
  return memo.value;
}

export function lastWicketText() {
  const b = gameBalls().findLast((x) => x.wicket);
  return b ? `${b.playerOut} was out ${b.wicket} (bowler ${b.bowler}) in over ${b.over} of ${TEAMS[b.innings - 1]}'s innings.` : null;
}

export function aiStatus() {
  const ready = script.filter((_, i) => cache.has(`ball:${i}`)).length;
  return { keyConfigured: !!(process.env.GROQ_API_KEY || process.env.GEMINI_API_KEY), commentaryReady: ready, commentaryTotal: script.length };
}

async function scoreOver(game: number, innings: number, over: number) {
  const balls = history.filter((b) => b.game === game);
  if (!isOverComplete(balls, innings, over)) return;
  const runs = scorecard(balls).innings[innings - 1].overRuns[over] ?? 0;
  const actual = bucketFor(runs);
  const points = BUCKETS.map((g: Bucket) => pointsFor(g, actual));
  const { rowCount } = await db.query(
    `update predictions set points = case bucket when '0-5' then $5::int when '6-10' then $6::int else $7::int end
     where match_id=$1 and game=$2 and innings=$3 and over_no=$4 and points is null`,
    [MATCH, game, innings, over, ...points]);
  // overs that will never be bowled (innings ended early) score nothing
  let voided = 0;
  if (isInningsOver(balls, innings)) {
    const last = Math.max(...balls.filter((b) => b.innings === innings).map((b) => b.over));
    voided = (await db.query("update predictions set points=0 where match_id=$1 and game=$2 and innings=$3 and over_no>$4 and points is null",
      [MATCH, game, innings, last])).rowCount ?? 0;
  }
  if (rowCount || voided) publish({ type: "leaderboard", innings, over, runs, bucket: actual });
}

// after a restart, score any over that finished but was not scored
async function scoreMissed() {
  const { rows } = await db.query("select distinct game, innings, over_no from predictions where match_id=$1 and points is null", [MATCH]);
  for (const r of rows) await scoreOver(r.game, r.innings, r.over_no);
}

async function save(key: string, text: string) {
  cache.set(key, text);
  await db.query("insert into ai_cache (key,text) values ($1,$2) on conflict (key) do update set text=$2", [key, text]);
}

async function summarise(innings: number) {
  const inn = scorecard(gameBalls()).innings[innings - 1];
  const bat = Object.entries(inn.batters).sort((a, b) => b[1].runs - a[1].runs)[0];
  const bowl = Object.entries(inn.bowlers).sort((a, b) => b[1].wickets - a[1].wickets || a[1].runs - b[1].runs)[0];
  const over = Object.entries(inn.overRuns).sort((a, b) => b[1] - a[1])[0];
  const facts = [
    `${TEAMS[innings - 1]} ${inn.runs}/${inn.wickets} in ${inn.overs} overs.`,
    `• ${bat[0]} top scored with ${bat[1].runs} from ${bat[1].balls}.`,
    `• ${bowl[0]} took ${bowl[1].wickets} for ${bowl[1].runs}.`,
    `• Over ${over[0]} was the biggest, with ${over[1]} runs.`,
  ].join("\n");
  let intro = await llm("Write one short, lively sentence introducing this cricket innings summary. Use no digits and add no facts.", facts);
  if (!intro || /\d/.test(intro)) intro = `${TEAMS[innings - 1]}'s innings is complete.`;
  await save(`summary:${innings}`, `${intro}\n${facts}`);
  memo = null;
  publish({ type: "summary", innings });
}

// One queue, so the timer and the admin endpoint can never create the same seq
let queue: Promise<unknown> = Promise.resolve();
export const nextBall = () => {
  const run = queue.then(bowl);
  queue = run.catch(() => {});
  return run;
};

// keeps this server's memory in step, whichever server bowled the ball
function remember({ live: _, ...msg }: Message & { live?: unknown }) {
  if (msg.seq <= (history.at(-1)?.seq ?? 0)) return;
  history.push(msg);
  if (msg.index === 0) history = history.filter((b) => b.game > msg.game - KEEP_GAMES);
  messages.push(msg);
  messages = messages.filter((m) => m.game > msg.game - KEEP_GAMES);
  memo = null;
}

async function bowl() {
  const last = history.at(-1);
  let game = last?.game ?? 1;
  let index = gameBalls().length;
  if (index >= script.length) { game++; index = 0; }
  const d = script[index];
  const ball: Ball = { ...d, seq: (last?.seq ?? 0) + 1, game, commentary: cache.get(`ball:${index}`) ?? templateLine(d) };
  await db.query(
    `insert into balls (match_id,seq,game,innings,over_no,ball_no,batter,bowler,runs_bat,extras,extra_type,wicket_type,player_out,commentary)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
    [MATCH, ball.seq, game, d.innings, d.over, d.ball, d.batter, d.bowler, d.runsBat, d.extras, d.extraType, d.wicket, d.playerOut, ball.commentary]);
  history.push(ball);
  const msg = toMessage(ball);
  history.pop();
  remember(msg);
  // live fans get the new figures with the ball, so nobody has to refetch
  const s = state();
  publish({ ...msg, live: { inn: s.scorecard.innings[d.innings - 1], target: s.scorecard.target, openOvers: s.openOvers } });

  // follow-up work must not stop the ball feed
  scoreOver(game, d.innings, d.over).catch((e) => console.error("scoring:", e.message));
  if (isInningsOver(gameBalls(), d.innings)) summarise(d.innings).catch((e) => console.error("summary:", e.message));
  if (d.wicket) notifyWicket(`${d.playerOut} is out ${d.wicket}. ${TEAMS[d.innings - 1]} ${msg.score.runs}/${msg.score.wickets}`).catch((e) => console.error("push:", e.message));
  if (index === 0 && game > KEEP_GAMES) await db.query("delete from balls where match_id=$1 and game <= $2", [MATCH, game - KEEP_GAMES]);
  return msg;
}

// Commentary is written in batches from ball data only, never blocking the feed.
// Balls already on screen are updated as soon as their line arrives.
async function fillCommentary() {
  if (!leader) return;
  const position = gameBalls().length;
  const missing = script.map((d, i) => ({ d, i })).filter(({ i }) => !cache.has(`ball:${i}`));
  // balls about to be bowled come first
  const todo = [...missing.filter((t) => t.i >= position), ...missing.filter((t) => t.i < position)].slice(0, 20);
  if (!todo.length) return;
  const out = await llm(
    "You write lively cricket commentary. For each numbered ball reply with one line 'NUMBER|commentary', under 15 words, keeping the player names. Use only the facts given. No digits. Do not mention scores, fielders, shot types or directions, or anything not given.",
    todo.map(({ d, i }) => `${i}: ${templateLine(d)}`).join("\n"),
    { model: "openai/gpt-oss-20b", timeoutMs: 20_000 });
  for (const line of out?.split("\n") ?? []) {
    const m = line.match(/^\s*(\d+)\s*\|\s*(.+)$/);
    const item = m && todo.find((t) => t.i === Number(m[1]));
    if (!m || !item || !isGroundedLine(m[2], item.d)) continue;
    const text = m[2].trim();
    await save(`ball:${item.i}`, text);
    const shown = messages.find((x) => x.game === currentGame() && x.index === item.i);
    if (shown) {
      await db.query("update balls set commentary=$1 where match_id=$2 and seq=$3", [text, MATCH, shown.seq]);
      publish({ type: "commentary", seq: shown.seq, text });
    }
  }
}

async function load() {
  for (const r of (await db.query("select * from ai_cache")).rows) cache.set(r.key, r.text);
  const { rows } = await db.query("select * from balls where match_id=$1 order by seq", [MATCH]);
  history = rows.map((r) => ({
    seq: r.seq, game: r.game, innings: r.innings, over: r.over_no, ball: r.ball_no, batter: r.batter, bowler: r.bowler,
    runsBat: r.runs_bat, extras: r.extras, extraType: r.extra_type, wicket: r.wicket_type, playerOut: r.player_out, commentary: r.commentary,
  }));
  messages = history.map(toMessage);
  memo = null;
}

export async function startMatch(deliver: (matchId: string, msg: object) => void) {
  bus = createBus(({ matchId, msg, from }: Envelope) => {
    if (from !== instanceId) {
      if (msg.type === "ball") remember(msg);
      if (msg.type === "commentary") for (const m of messages) if (m.seq === msg.seq) { m.commentary = msg.text; m.ai = true; }
      if (msg.type === "summary") db.query("select * from ai_cache where key like 'summary:%'").then((r) => { for (const x of r.rows) cache.set(x.key, x.text); memo = null; }).catch(() => {});
      memo = null;
    } else if (msg.type === "commentary") {
      for (const m of messages) if (m.seq === msg.seq) { m.commentary = msg.text; m.ai = true; }
      memo = null;
    }
    deliver(matchId, msg);
  });
  await load();

  const every = Number(process.env.BALL_MS) || 2500;
  const tick = async () => {
    const start = Date.now();
    try {
      const is = await bus.lead();
      if (is && !leader) { await load(); await scoreMissed(); }
      leader = is;
      if (leader) await nextBall();
    } catch (e) {
      console.error("simulator:", (e as Error).message);
      await load().catch(() => {}); // resync with the database after any failure
    }
    setTimeout(tick, Math.max(0, every - (Date.now() - start)));
  };
  await tick();
  const fill = () => fillCommentary().catch((e) => console.error("commentary:", e.message)).finally(() => setTimeout(fill, 45_000));
  fill();
}
