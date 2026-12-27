import type { Ball, State } from "./api";

const label = (b: Ball) => (b.wicket ? "W" : b.extraType === "wide" ? "Wd" : b.extraType === "noball" ? "Nb" : String(b.runs));
export const dotClass = (b: Ball) => (b.wicket ? "dot out" : b.runsBat === 6 ? "dot six" : b.runsBat === 4 ? "dot four" : "dot");
export const Dot = ({ b }: { b: Ball }) => <span className={dotClass(b)}>{label(b)}</span>;

export function Hero({ state }: { state: State }) {
  const { scorecard: card, teams, recent } = state;
  const i = card.current - 1;
  const inn = card.innings[i];
  const last = recent[0];
  const thisOver = last ? recent.filter((b) => b.innings === last.innings && b.over === last.over).reverse() : [];
  const atCrease = Object.entries(inn.batters).filter(([, b]) => !b.out).slice(-2);
  const bowler = last && inn.bowlers[last.bowler];
  const need = card.target ? card.target - card.innings[1].runs : 0;
  const left = 120 - inn.legal;

  return (
    <section className="hero" aria-label="Scoreboard">
      <div className="teams">
        {teams.map((t, n) => (
          <div key={t} className={n === i ? "team batting" : "team"}>
            <span className={`badge t${n}`} aria-hidden="true">{t.slice(0, 3).toUpperCase()}</span>
            <span>{t}</span>
            <strong>{n === 0 || card.current === 2 ? `${card.innings[n].runs}/${card.innings[n].wickets}` : "–"}</strong>
            <small>{n === 0 || card.current === 2 ? `${card.innings[n].overs} ov` : "yet to bat"}</small>
          </div>
        ))}
      </div>
      <p className="status" aria-live="polite">
        {state.result ?? (card.target
          ? `${teams[1]} need ${Math.max(0, need)} from ${left} balls · required rate ${left ? ((Math.max(0, need) * 6) / left).toFixed(2) : "0.00"}`
          : `${teams[i]} batting · run rate ${inn.runRate} · projected ${inn.legal ? Math.round((inn.runs / inn.legal) * 120) : 0}`)}
      </p>
      {card.target && <progress max={card.target} value={Math.min(card.target, card.innings[1].runs)} aria-label="Chase progress" />}
      {last && !state.result && (
        <div className="crease">
          <ul aria-label="Batters">{atCrease.map(([n, b]) => <li key={n}>{n}{n === last.batter ? " *" : ""} <b>{b.runs}</b> <small>({b.balls})</small></li>)}</ul>
          {bowler && <p>{last.bowler} <b>{bowler.wickets}/{bowler.runs}</b> <small>({Math.floor(bowler.legal / 6)}.{bowler.legal % 6})</small></p>}
        </div>
      )}
      <div className="over" aria-label="This over">{thisOver.map((b) => <Dot key={b.seq} b={b} />)}</div>
    </section>
  );
}

// cumulative runs per over for both teams
function Worm({ state }: { state: State }) {
  const lines = state.scorecard.innings.map((inn) => {
    let total = 0;
    return [0, ...Object.values(inn.overRuns).map((r) => (total += r))];
  });
  const max = Math.max(50, ...lines.flat());
  return (
    <figure className="card">
      <figcaption>Run progression: {state.teams.map((t, i) => <span key={t} className={`key t${i}`}>{t}</span>)}</figcaption>
      <svg viewBox="0 0 320 140" role="img" aria-label={state.teams.map((t, i) => `${t} ${state.scorecard.innings[i].runs} runs`).join(", ")}>
        {[0, 0.5, 1].map((f) => <g key={f}><line x1="30" x2="315" y1={125 - f * 115} y2={125 - f * 115} className="grid" /><text x="0" y={129 - f * 115}>{Math.round(f * max)}</text></g>)}
        {lines.map((l, i) => l.length > 1 && <polyline key={i} className={`line t${i}`} points={l.map((v, o) => `${30 + o * 14.25},${125 - (v / max) * 115}`).join(" ")} />)}
        <text x="280" y="139">20 ov</text>
      </svg>
    </figure>
  );
}

export function Scorecard({ state }: { state: State }) {
  return <>
    <Worm state={state} />
    {state.scorecard.innings.map((inn, i) => inn.legal === 0 && inn.runs === 0 ? null : (
      <section key={i} className="card">
        <h2>{state.teams[i]} {inn.runs}/{inn.wickets} <small>({inn.overs} overs)</small></h2>
        <table><thead><tr><th>Batter</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th>SR</th></tr></thead>
          <tbody>{Object.entries(inn.batters).map(([n, b]) => <tr key={n}><th scope="row">{n}{b.out ? "" : " *"}</th><td>{b.runs}</td><td>{b.balls}</td><td>{b.fours}</td><td>{b.sixes}</td><td>{b.balls ? Math.round((b.runs * 100) / b.balls) : 0}</td></tr>)}</tbody></table>
        <table><thead><tr><th>Bowler</th><th>O</th><th>R</th><th>W</th><th>Econ</th></tr></thead>
          <tbody>{Object.entries(inn.bowlers).map(([n, b]) => <tr key={n}><th scope="row">{n}</th><td>{Math.floor(b.legal / 6)}.{b.legal % 6}</td><td>{b.runs}</td><td>{b.wickets}</td><td>{b.legal ? ((b.runs * 6) / b.legal).toFixed(1) : "0.0"}</td></tr>)}</tbody></table>
      </section>
    ))}
  </>;
}
