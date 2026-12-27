// The live demo match: simulator, stored state, scoring and AI text.
import { db } from "./db.js";
import { llm } from "./ai.js";
import { BUCKETS, bucketFor, buildScript, isOverComplete, pointsFor, scorecard, templateLine, type Ball, type Bucket } from "./logic.js";

export const MATCH = "demo";
const KEEP_GAMES = 3; // older loops are deleted so the free database never fills up
const script = buildScript();
let history: Ball[] = [];
const cache = new Map<string, string>();
let publish: (msg: object) => void = () => {};

const gameBalls = () => history.filter((b) => b.game === history.at(-1)?.game);
const toMessage = (b: Ball) => {
  const upTo = history.filter((x) => x.game === b.game && x.seq <= b.seq);
  const card = scorecard(upTo);
  const { batters, bowlers, overRuns, ...score } = card.innings[b.innings - 1];
  return { type: "ball", matchId: MATCH, ...b, runs: b.runsBat + b.extras, score: { ...score, target: card.target } };
};

// messages are built once, when a ball is stored, so replay costs almost nothing
let messages: ReturnType<typeof toMessage>[] = [];
export const ballsSince = (since: number) => messages.filter((m) => m.seq > since);

export function state() {
  const balls = gameBalls();
  const last = balls.at(-1);
  const summaries = [1, 2].map((n) => cache.get(`summary:${n}`)).filter((_, i) => last && (last.innings > i + 1 || isInningsOver(balls, i + 1)));
  return { matchId: MATCH, game: last?.game ?? 1, gameStartSeq: balls[0]?.seq ?? 1, scorecard: scorecard(balls), summaries };
}

export function lastWicketText() {
  const b = gameBalls().findLast((x) => x.wicket);
  return b ? `${b.playerOut} was out ${b.wicket}, bowling by ${b.bowler}, in over ${b.over} of innings ${b.innings}.` : null;
}

// The only over fans may predict is the one after the over being played
export function openOvers() {
  const last = gameBalls().at(-1);
  if (!last) return [];
  const open: { innings: number; over: number }[] = [];
  if (last.over < 20 && !isInningsOver(gameBalls(), last.innings)) open.push({ innings: last.innings, over: last.over + 1 });
  if (last.innings === 1 && (last.over >= 20 || isInningsOver(gameBalls(), 1) || scorecard(gameBalls()).innings[0].wickets >= 9)) open.push({ innings: 2, over: 1 });
  return open;
}
export const currentGame = () => history.at(-1)?.game ?? 1;

function isInningsOver(balls: Ball[], innings: number) {
  if (balls.some((b) => b.innings > innings)) return true;
  const card = scorecard(balls);
  const c = card.innings[innings - 1];
  return c.wickets >= 10 || c.legal >= 120 || (innings === 2 && c.runs > card.innings[0].runs);
}

async function scoreOver(ball: Ball) {
  const balls = gameBalls();
  if (!isOverComplete(balls, ball.innings, ball.over)) return;
  const runs = scorecard(balls).innings[ball.innings - 1].overRuns[ball.over] ?? 0;
  const actual = bucketFor(runs);
  const points = BUCKETS.map((g: Bucket) => pointsFor(g, actual));
  await db.query(
    `update predictions set points = case bucket when '0-5' then $5::int when '6-10' then $6::int else $7::int end
     where match_id=$1 and game=$2 and innings=$3 and over_no=$4 and points is null`,
    [MATCH, ball.game, ball.innings, ball.over, ...points]);
  publish({ type: "leaderboard", innings: ball.innings, over: ball.over, runs, bucket: actual });
}

async function save(key: string, text: string) {
  cache.set(key, text);
  await db.query("insert into ai_cache (key,text) values ($1,$2) on conflict (key) do update set text=$2", [key, text]);
}

async function summarise(innings: number) {
  const card = scorecard(gameBalls());
  const inn = card.innings[innings - 1];
  const bat = Object.entries(inn.batters).sort((a, b) => b[1].runs - a[1].runs)[0];
  const bowl = Object.entries(inn.bowlers).sort((a, b) => b[1].wickets - a[1].wickets || a[1].runs - b[1].runs)[0];
  const over = Object.entries(inn.overRuns).sort((a, b) => b[1] - a[1])[0];
  const highlights = [
    `${bat[0]} top scored with ${bat[1].runs}.`,
    `${bowl[0]} took ${bowl[1].wickets} for ${bowl[1].runs}.`,
    `Over ${over[0]} was the biggest, with ${over[1]} runs.`,
  ];
  const facts = `Innings ${innings}: ${inn.runs}/${inn.wickets} in ${inn.overs} overs. ${highlights.join(" ")}`;
  let intro = await llm("Write one short, lively sentence introducing this cricket innings. Use no digits.", facts);
  if (!intro || /\d/.test(intro)) intro = "Innings over.";
  const text = `${intro}\n${facts}`;
  await save(`summary:${innings}`, text);
  publish({ type: "summary", innings, text });
}

// One queue, so the timer and the admin endpoint can never create the same seq
let queue: Promise<unknown> = Promise.resolve();
export const nextBall = () => {
  const run = queue.then(bowl);
  queue = run.catch(() => {});
  return run;
};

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
  messages.push(msg);
  publish(msg);

  // follow-up work must not stop the ball feed
  scoreOver(ball).catch((e) => console.error("scoring:", e.message));
  if (isInningsOver(gameBalls(), d.innings)) summarise(d.innings).catch((e) => console.error("summary:", e.message));
  if (index === 0 && game > KEEP_GAMES) {
    history = history.filter((b) => b.game > game - KEEP_GAMES);
    messages = messages.filter((m) => m.game > game - KEEP_GAMES);
    await db.query("delete from balls where match_id=$1 and game <= $2", [MATCH, game - KEEP_GAMES]);
  }
  return msg;
}

// Commentary is written in batches, from ball data only, and never blocks the feed
async function fillCommentary() {
  const todo = script.map((d, i) => ({ d, i })).filter(({ i }) => !cache.has(`ball:${i}`)).slice(0, 20);
  if (!todo.length) return;
  const out = await llm(
    "You write cricket commentary. For each numbered ball reply with one line 'NUMBER|commentary', under 15 words. Use only the facts given. Do not write any digits in the commentary, and do not mention scores, fielders, shot direction or anything not given.",
    todo.map(({ d, i }) => `${i}: ${templateLine(d)}`).join("\n"),
    { model: "openai/gpt-oss-20b", timeoutMs: 20_000 });
  for (const line of out?.split("\n") ?? []) {
    const m = line.match(/^\s*(\d+)\s*\|\s*(.+)$/);
    if (m && !/\d/.test(m[2]) && todo.some((t) => t.i === Number(m[1]))) await save(`ball:${m[1]}`, m[2].trim());
  }
}

export async function startMatch(send: (msg: object) => void) {
  publish = send;
  for (const r of (await db.query("select * from ai_cache")).rows) cache.set(r.key, r.text);
  const { rows } = await db.query("select * from balls where match_id=$1 order by seq", [MATCH]);
  history = rows.map((r) => ({
    seq: r.seq, game: r.game, innings: r.innings, over: r.over_no, ball: r.ball_no, batter: r.batter, bowler: r.bowler,
    runsBat: r.runs_bat, extras: r.extras, extraType: r.extra_type, wicket: r.wicket_type, playerOut: r.player_out, commentary: r.commentary,
  }));
  messages = history.map(toMessage);

  const every = Number(process.env.BALL_MS) || 2500;
  const tick = async () => {
    const start = Date.now();
    await nextBall().catch((e) => console.error("simulator:", e.message));
    setTimeout(tick, Math.max(0, every - (Date.now() - start)));
  };
  tick();
  const fill = () => fillCommentary().catch((e) => console.error("commentary:", e.message)).finally(() => setTimeout(fill, 45_000));
  fill();
}
