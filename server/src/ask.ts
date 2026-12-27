// "Ask the match": the LLM may only CHOOSE a query. Code computes every number.
import { oversText, TEAMS, type Scorecard } from "./logic.js";

export const INTENTS = ["score", "top_scorer", "top_wicket_taker", "run_rate", "target", "last_wicket", "over_runs", "boundaries"] as const;
export type Intent = (typeof INTENTS)[number] | "player";

export const REFUSAL = "I can't answer that from this match's data. Try: score, top scorer, top wicket taker, run rate, target, last wicket, runs in over 3, sixes, or a player's name (runs, strike rate, economy).";

// things the ball data can never answer
export const isOutOfScope = (q: string) =>
  /\b(will|predict\w*|going to|weather|toss|career|ipl|season|yesterday|history|record|20\d\d|age|salary|captain|favou?rite|born|married|why|catch(es)?|partnership|maiden|dot balls?|wides?|no.?balls?|extras)\b/i.test(q);

export const findTeam = (q: string) => TEAMS.findIndex((t) => new RegExp(`\\b${t}\\b`, "i").test(q));

const names = (card: Scorecard) => card.innings.flatMap((i) => [...Object.keys(i.batters), ...Object.keys(i.bowlers)]);
export const findPlayer = (q: string, card: Scorecard) => names(card).find((n) => new RegExp(`\\b${n}\\b`, "i").test(q)) ?? null;

// "how many runs did Kohli score" must not be answered with the team total
const GENERIC = new Set("the a an this that these each both all any our their they we it what who how there team teams match game innings chase over overs ball balls last current first second top most highest best side far".split(" "));
export const namesStranger = (q: string) =>
  [...q.toLowerCase().matchAll(/\b(?:did|has|does|by|of|for|about)\s+([a-z]+)|\b([a-z]+)['’]s\b/g)]
    .some((m) => { const w = m[1] ?? m[2]; return !GENERIC.has(w) && findTeam(w) < 0; });

export function matchIntent(q: string, card: Scorecard): Intent | null {
  if (findPlayer(q, card)) return /run|scor|wicket|figure|ball|six|four|how|stat|bowl|bat|strike|econom|out\b/i.test(q) ? "player" : null;
  if (namesStranger(q)) return null;
  if (/strike ?rate|econom|average/i.test(q)) return null; // needs a player's name
  if (/(top|highest|most).*(scor|runs)|best bat/i.test(q)) return "top_scorer";
  if (/(top|most|highest|best).*(wicket|bowl)/i.test(q)) return "top_wicket_taker";
  if (/run ?rate/i.test(q)) return "run_rate";
  if (/target|\bneed|chase|required/i.test(q)) return "target";
  if (/(last|latest|recent).*(wicket|out\b)|who.*got out/i.test(q)) return "last_wicket";
  if (/over\s*\d+|last over|this over|current over/i.test(q)) return "over_runs";
  if (/\b(sixes|fours|boundar\w+)\b/i.test(q)) return "boundaries";
  if (/score|how many runs|total|wickets/i.test(q)) return "score";
  return null;
}

export function answer(intent: Intent, q: string, card: Scorecard, lastOut: string | null): string {
  const asked = findTeam(q); // -1 when no team is named
  // which innings the question is about: the named team's, else the current one
  const i = asked >= 0 ? asked : card.current - 1;
  const inn = card.innings[i];
  const team = TEAMS[i];
  const batted = inn.legal > 0 || inn.runs > 0;
  const scope = asked >= 0 ? [card.innings[asked]] : card.innings;
  const batters = scope.flatMap((x) => Object.entries(x.batters));
  // a team's bowlers bowl in the other team's innings
  const bowlers = (asked >= 0 ? [card.innings[1 - asked]] : card.innings).flatMap((x) => Object.entries(x.bowlers));
  const who = asked >= 0 ? ` for ${team}` : "";
  if (!batted && ["score", "run_rate", "over_runs"].includes(intent)) return `${team} haven't batted yet in this match.`;

  switch (intent) {
    case "score":
      return `${team} ${i === card.current - 1 ? "are" : "scored"} ${inn.runs}/${inn.wickets} in ${inn.overs} overs.`;
    case "run_rate":
      return `${team}'s run rate is ${inn.runRate}.`;
    case "target": {
      if (!card.target) return "There is no target yet: the first innings is still on.";
      const chase = card.innings[1];
      const need = card.target - chase.runs;
      return need <= 0 ? `${TEAMS[1]} have reached the target of ${card.target}.` : `Target ${card.target}. ${TEAMS[1]} need ${need} from ${120 - chase.legal} balls.`;
    }
    case "top_scorer": {
      const top = batters.sort((a, b) => b[1].runs - a[1].runs)[0];
      return top ? `${top[0]} is the top scorer${who} with ${top[1].runs} from ${top[1].balls} balls.` : "No balls have been faced yet.";
    }
    case "top_wicket_taker": {
      const top = bowlers.sort((a, b) => b[1].wickets - a[1].wickets || a[1].runs - b[1].runs)[0];
      return top && top[1].wickets ? `${top[0]} has the most wickets${who}: ${top[1].wickets} for ${top[1].runs}.` : "No wickets have fallen to a bowler yet.";
    }
    case "last_wicket":
      return lastOut ?? "No wickets have fallen yet.";
    case "over_runs": {
      const current = Math.max(0, ...Object.keys(inn.overRuns).map(Number));
      const n = Number(q.match(/over\s*(\d+)/i)?.[1] ?? (/last over/i.test(q) && inn.legal % 6 !== 0 ? current - 1 : current));
      return inn.overRuns[n] === undefined ? `That over hasn't been bowled by ${team === TEAMS[0] ? TEAMS[1] : TEAMS[0]}.` : `Over ${n} of ${team}'s innings: ${inn.overRuns[n]} runs.`;
    }
    case "boundaries": {
      const count = (k: "fours" | "sixes") => batters.reduce((sum, [, b]) => sum + b[k], 0);
      return `${asked >= 0 ? team : "Both teams"} so far: ${count("fours")} fours and ${count("sixes")} sixes.`;
    }
    case "player": {
      const name = findPlayer(q, card)!;
      const parts: string[] = [];
      for (const x of card.innings) {
        const bat = x.batters[name], bowl = x.bowlers[name];
        if (bat) {
          const sr = bat.balls ? ((bat.runs * 100) / bat.balls).toFixed(1) : "0.0";
          parts.push(`${bat.runs} runs from ${bat.balls} balls, strike rate ${sr}, ${bat.fours} fours, ${bat.sixes} sixes, ${bat.out ? "out" : "not out"}`);
        }
        if (bowl) {
          const eco = bowl.legal ? ((bowl.runs * 6) / bowl.legal).toFixed(2) : "0.00";
          parts.push(`bowling ${oversText(bowl.legal)} overs, ${bowl.wickets} wickets for ${bowl.runs}, economy ${eco}`);
        }
      }
      return `${name}: ${parts.join("; ")}.`;
    }
  }
}
