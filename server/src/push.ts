// Web push for wickets. The server keys are created once and kept in the database.
import { generateVAPIDKeys, sendNotification, setVapidDetails } from "web-push";
import { db } from "./db.js";

let publicKey = "";
let lastSent = 0;

export async function initPush() {
  const fresh = JSON.stringify(generateVAPIDKeys());
  await db.query("insert into ai_cache (key,text) values ('vapid',$1) on conflict do nothing", [fresh]);
  const keys = JSON.parse((await db.query("select text from ai_cache where key='vapid'")).rows[0].text);
  publicKey = keys.publicKey;
  setVapidDetails(`mailto:${process.env.ADMIN_EMAIL ?? "admin@example.com"}`, keys.publicKey, keys.privateKey);
}
export const pushKey = () => publicKey;

// only real browser push services, so nobody can make the server call arbitrary addresses
export function isPushEndpoint(url: string) {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && /(^|\.)(googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/.test(u.hostname);
  } catch { return false; }
}

export async function notifyWicket(body: string) {
  if (Date.now() - lastSent < 60_000) return; // the demo has many wickets; at most one alert a minute
  lastSent = Date.now();
  const { rows } = await db.query("select endpoint, data from push_subscriptions limit 500");
  await Promise.allSettled(rows.map((r) =>
    sendNotification(r.data, JSON.stringify({ title: "Wicket!", body }), { TTL: 60 }).catch(async (e) => {
      if (e.statusCode === 404 || e.statusCode === 410) await db.query("delete from push_subscriptions where endpoint=$1", [r.endpoint]);
    })));
}
