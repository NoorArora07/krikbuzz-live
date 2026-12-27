// Pure functions: no database, no network. This is what the unit tests cover.

export type Delivery = {
  innings: number; over: number; ball: number;
  batter: string; bowler: string;
  runsBat: number; extras: number; extraType: "wide" | "noball" | "bye" | "legbye" | null;
  wicket: "bowled" | "caught" | "lbw" | "run out" | null; playerOut: string | null;
};
export type Ball = Delivery & { seq: number; game: number; commentary: string };
export type Bucket = "0-5" | "6-10" | "11+";

export const BUCKETS: Bucket[] = ["0-5", "6-10", "11+"];
export const isLegal = (b: Delivery) => b.extraType !== "wide" && b.extraType !== "noball";
export const bucketFor = (runs: number): Bucket => (runs <= 5 ? "0-5" : runs <= 10 ? "6-10" : "11+");

// 10 for the right bucket, 3 for a neighbouring one, else 0
export function pointsFor(guess: Bucket, actual: Bucket) {
  const gap = Math.abs(BUCKETS.indexOf(guess) - BUCKETS.indexOf(actual));
  return gap === 0 ? 10 : gap === 1 ? 3 : 0;
}

export const oversText = (legal: number) => `${Math.floor(legal / 6)}.${legal % 6}`;

export function scorecard(balls: Delivery[]) {
  const innings = [1, 2].map((n) => {
    const list = balls.filter((b) => b.innings === n);
    let runs = 0, wickets = 0, legal = 0;
    const batters: Record<string, { runs: number; balls: number; fours: number; sixes: number; out: boolean }> = {};
    const bowlers: Record<string, { legal: number; runs: number; wickets: number }> = {};
    const overs: Record<number, number> = {};
    for (const b of list) {
      const total = b.runsBat + b.extras;
      runs += total;
      overs[b.over] = (overs[b.over] ?? 0) + total;
      const bat = (batters[b.batter] ??= { runs: 0, balls: 0, fours: 0, sixes: 0, out: false });
      const bowl = (bowlers[b.bowler] ??= { legal: 0, runs: 0, wickets: 0 });
      bat.runs += b.runsBat;
      if (b.extraType !== "wide") bat.balls++;
      if (b.runsBat === 4) bat.fours++;
      if (b.runsBat === 6) bat.sixes++;
      // byes and leg byes are not charged to the bowler
      bowl.runs += b.extraType === "bye" || b.extraType === "legbye" ? b.runsBat : total;
      if (isLegal(b)) { legal++; bowl.legal++; }
      if (b.wicket) {
        wickets++;
        if (b.wicket !== "run out") bowl.wickets++;
        const out = b.playerOut ?? b.batter;
        (batters[out] ??= { runs: 0, balls: 0, fours: 0, sixes: 0, out: false }).out = true;
      }
    }
    const runRate = legal ? Number(((runs * 6) / legal).toFixed(2)) : 0;
    return { innings: n, runs, wickets, legal, overs: oversText(legal), runRate, batters, bowlers, overRuns: overs };
  });
  const current = balls.at(-1)?.innings ?? 1;
  const target = current === 2 ? innings[0].runs + 1 : null;
  return { current, target, innings };
}
export type Scorecard = ReturnType<typeof scorecard>;

export function isOverComplete(balls: Delivery[], innings: number, over: number) {
  const card = scorecard(balls).innings[innings - 1];
  const legalInOver = balls.filter((b) => b.innings === innings && b.over === over && isLegal(b)).length;
  const chased = innings === 2 && card.runs > scorecard(balls).innings[0].runs;
  return legalInOver >= 6 || card.wickets >= 10 || chased;
}

// A seeded generator builds the same demo match every loop, so AI text can be generated once and reused
export function buildScript(seed = 7): Delivery[] {
  let s = seed;
  const rand = () => (s = (s * 48271) % 2147483647) / 2147483647;
  const teams = [
    ["Rohan", "Ishan", "Surya", "Tilak", "Hardik", "David", "Naman", "Deepak", "Bumrah", "Boult", "Chahar"],
    ["Ruturaj", "Devon", "Rachin", "Shivam", "Jadeja", "Dhoni", "Sam", "Ashwin", "Noor", "Khaleel", "Pathirana"],
  ];
  const script: Delivery[] = [];
  let firstTotal = 0;
  for (let innings = 1; innings <= 2; innings++) {
    const bat = teams[innings - 1];
    const bowl = teams[2 - innings].slice(6);
    let striker = 0, other = 1, next = 2, wickets = 0, total = 0;
    const done = () => wickets >= 10 || (innings === 2 && total > firstTotal);
    for (let over = 1; over <= 20 && !done(); over++) {
      const bowler = bowl[(over - 1) % bowl.length];
      let legal = 0, ball = 0;
      while (legal < 6 && !done()) {
        ball++;
        const r = rand();
        const d: Delivery = { innings, over, ball, batter: bat[striker], bowler, runsBat: 0, extras: 0, extraType: null, wicket: null, playerOut: null };
        if (r < 0.04) { d.extraType = "wide"; d.extras = 1; }
        else if (r < 0.05) { d.extraType = "noball"; d.extras = 1; d.runsBat = 1; }
        else if (r < 0.065) { d.extraType = "legbye"; d.extras = 1; }
        else if (r < 0.11) { d.wicket = rand() < 0.5 ? "caught" : rand() < 0.5 ? "bowled" : "lbw"; d.playerOut = d.batter; }
        else d.runsBat = r < 0.42 ? 0 : r < 0.72 ? 1 : r < 0.81 ? 2 : r < 0.82 ? 3 : r < 0.93 ? 4 : 6;
        script.push(d);
        total += d.runsBat + d.extras;
        if (isLegal(d)) legal++;
        const ran = d.extraType === "legbye" ? d.extras : d.runsBat;
        if (d.wicket) { wickets++; if (next < 11) striker = next++; }
        else if (ran % 2 === 1) [striker, other] = [other, striker];
      }
      [striker, other] = [other, striker];
    }
    if (innings === 1) firstTotal = total;
  }
  return script;
}

export function isInningsOver(balls: Delivery[], innings: number) {
  if (balls.some((b) => b.innings > innings)) return true;
  const card = scorecard(balls);
  const c = card.innings[innings - 1];
  return c.wickets >= 10 || c.legal >= 120 || (innings === 2 && c.runs > card.innings[0].runs);
}

export type Window = { game: number; innings: number; over: number };

// Which overs can be predicted right now. An over closes as soon as its first ball is bowled.
export function openWindows(balls: Delivery[], game: number): Window[] {
  const last = balls.at(-1);
  if (!last) return [{ game, innings: 1, over: 1 }];
  const open: Window[] = [];
  const over = isInningsOver(balls, last.innings);
  if (last.over < 20 && !over) open.push({ game, innings: last.innings, over: last.over + 1 });
  if (last.innings === 1) {
    const { wickets } = scorecard(balls).innings[0];
    if (last.over >= 18 || wickets >= 7 || over) open.push({ game, innings: 2, over: 1 });
  } else {
    // the chase can end on any ball, so the next match's first over is open throughout it
    open.push({ game: game + 1, innings: 1, over: 1 });
  }
  return open;
}

export function result(balls: Delivery[], teams: string[]) {
  const [a, b] = scorecard(balls).innings;
  if (a.runs === b.runs) return "Match tied";
  const by = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;
  return b.runs > a.runs ? `${teams[1]} won by ${by(10 - b.wickets, "wicket")}` : `${teams[0]} won by ${by(a.runs - b.runs, "run")}`;
}

// Reject AI lines that contain digits or claim something the ball data does not show
export function isGroundedLine(line: string, d: Delivery) {
  if (/\d/.test(line) || line.length > 160) return false;
  if (!d.wicket && /\b(out|wicket|caught|lbw|dismissed)\b/i.test(line)) return false;
  if (d.runsBat !== 6 && /\b(six|maximum)\b/i.test(line)) return false;
  if (d.runsBat !== 4 && /\b(four|boundary)\b/i.test(line)) return false;
  return true;
}

export function templateLine(d: Delivery) {
  const who = `${d.bowler} to ${d.batter}`;
  if (d.wicket) return `${who}: OUT, ${d.wicket}!`;
  if (d.extraType) return `${who}: ${d.extraType}, ${d.runsBat + d.extras} to the total.`;
  if (d.runsBat === 6) return `${who}: SIX!`;
  if (d.runsBat === 4) return `${who}: FOUR!`;
  return d.runsBat === 0 ? `${who}: no run.` : `${who}: ${d.runsBat} run${d.runsBat > 1 ? "s" : ""}.`;
}

const BLOCKED = /\b(fuck\w*|shit\w*|bitch\w*|asshole|bastard|cunt|slut|whore|chutiya\w*|madarchod|bhenchod|bh?osdi?ke?|gandu|randi|kill yourself)\b/i;
// also catches f.u.c.k and sh1t style spellings
export function hasBlockedWord(text: string) {
  const plain = text.toLowerCase().replace(/[@4]/g, "a").replace(/[1!]/g, "i").replace(/0/g, "o").replace(/[$5]/g, "s").replace(/3/g, "e");
  const joined = plain.replace(/\b(?:\w[.\-_*\s]){2,}\w\b/g, (m) => m.replace(/[^a-z]/g, ""));
  return BLOCKED.test(plain) || BLOCKED.test(joined);
}

// Sliding window: at most `max` hits per `windowMs` for each key
export function rateLimiter(max: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  return (key: string, now = Date.now()) => {
    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    const ok = recent.length < max;
    if (ok) recent.push(now);
    hits.set(key, recent);
    return ok;
  };
}

export const TEAMS = ["Mumbai", "Chennai"];
