// "Ask the match": the LLM may only CHOOSE a query. Code computes every number.
import { type Scorecard } from "./logic.js";

export const INTENTS = ["score", "top_scorer", "top_wicket_taker", "run_rate", "target", "last_wicket", "over_runs", "boundaries", "player"] as const;
export type Intent = (typeof INTENTS)[number];

export const REFUSAL = "I can't answer that from this match's data. Try: score, top scorer, top wicket taker, run rate, target, last wicket, runs in over 3, sixes, or a player's name.";

// things the ball data can never answer
export const isOutOfScope = (q: string) =>
  /\b(will|predict\w*|going to|weather|toss|career|ipl|season|yesterday|history|record|20\d\d|age|salary|captain)\b/i.test(q);

export function findPlayer(q: string, card: Scorecard) {
  const names = card.innings.flatMap((i) => [...Object.keys(i.batters), ...Object.keys(i.bowlers)]);
  return names.find((n) => new RegExp(`\\b${n}\\b`, "i").test(q)) ?? null;
}

export function matchIntent(q: string, card: Scorecard): Intent | null {
  if (findPlayer(q, card)) return /run|scor|wicket|figure|ball|six|four|how|stat|bowl|bat/i.test(q) ? "player" : null;
  if (/(top|highest|most).*(scor|runs)|best bat/i.test(q)) return "top_scorer";
  if (/(top|most|highest).*wicket|best bowl/i.test(q)) return "top_wicket_taker";
  if (/run ?rate/i.test(q)) return "run_rate";
  if (/target|need|chase/i.test(q)) return "target";
  if (/(last|latest|recent).*(wicket|out)|who.*got out/i.test(q)) return "last_wicket";
  if (/over\s*\d+|last over|this over/i.test(q)) return "over_runs";
  if (/\b(sixes|fours|boundar\w+)\b/i.test(q)) return "boundaries";
  if (/score|how many runs|total|wickets/i.test(q)) return "score";
  return null;
}

export function answer(intent: Intent, q: string, card: Scorecard, lastOut: string | null): string {
  const inn = card.innings[card.current - 1];
  const team = card.current === 1 ? "Mumbai" : "Chennai";
  const all = card.innings.flatMap((i) => Object.entries(i.batters));
  switch (intent) {
    case "score":
      return `${team} are ${inn.runs}/${inn.wickets} after ${inn.overs} overs.`;
    case "run_rate":
      return `${team}'s run rate is ${inn.runRate}.`;
    case "target":
      if (!card.target) return "There is no target yet: the first innings is still on.";
      return `Target ${card.target}. ${Math.max(0, card.target - inn.runs)} runs needed from ${120 - inn.legal} balls.`;
    case "top_scorer": {
      const top = all.sort((a, b) => b[1].runs - a[1].runs)[0];
      return top ? `${top[0]} is the top scorer with ${top[1].runs} from ${top[1].balls} balls.` : "No balls have been bowled yet.";
    }
    case "top_wicket_taker": {
      const top = card.innings.flatMap((i) => Object.entries(i.bowlers)).sort((a, b) => b[1].wickets - a[1].wickets || a[1].runs - b[1].runs)[0];
      return top && top[1].wickets ? `${top[0]} has the most wickets: ${top[1].wickets} for ${top[1].runs}.` : "No wickets have fallen to a bowler yet.";
    }
    case "last_wicket":
      return lastOut ?? "No wickets have fallen yet.";
    case "over_runs": {
      const played = Object.keys(inn.overRuns).map(Number);
      const asked = Number(q.match(/over\s*(\d+)/i)?.[1] ?? (/last over/i.test(q) ? Math.max(...played) - 1 : Math.max(...played)));
      return inn.overRuns[asked] === undefined ? "That over hasn't been bowled in this innings." : `Over ${asked}: ${inn.overRuns[asked]} runs.`;
    }
    case "boundaries": {
      const count = (k: "fours" | "sixes") => all.reduce((sum, [, b]) => sum + b[k], 0);
      return `So far in this match: ${count("fours")} fours and ${count("sixes")} sixes.`;
    }
    case "player": {
      const name = findPlayer(q, card);
      if (!name) return REFUSAL;
      const parts: string[] = [];
      for (const i of card.innings) {
        const bat = i.batters[name], bowl = i.bowlers[name];
        if (bat) parts.push(`${bat.runs} runs from ${bat.balls} balls (${bat.fours} fours, ${bat.sixes} sixes)${bat.out ? ", out" : ", not out"}`);
        if (bowl) parts.push(`${bowl.wickets} wickets for ${bowl.runs} runs`);
      }
      return `${name}: ${parts.join("; ")}.`;
    }
  }
}
