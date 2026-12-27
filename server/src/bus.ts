// Optional Redis. Without REDIS_URL there is one server and everything stays in memory.
// With it, several servers share every message and exactly one of them runs the simulator.
import { Redis } from "ioredis";
import { randomUUID } from "node:crypto";

export type Envelope = { matchId: string; msg: any; from: string };
export const instanceId = randomUUID();

export function createBus(onMessage: (e: Envelope) => void) {
  const url = process.env.REDIS_URL;
  if (!url) {
    return { publish: (matchId: string, msg: object) => onMessage({ matchId, msg, from: instanceId }), lead: async () => true };
  }
  const pub = new Redis(url), sub = new Redis(url);
  for (const r of [pub, sub]) r.on("error", (e) => console.error("redis:", e.message));
  sub.subscribe("krikbuzz").catch((e) => console.error("redis:", e.message));
  sub.on("message", (_channel, raw) => onMessage(JSON.parse(raw)));
  return {
    publish: (matchId: string, msg: object) => {
      pub.publish("krikbuzz", JSON.stringify({ matchId, msg, from: instanceId })).catch((e) => console.error("redis:", e.message));
    },
    // take or renew a 10 second lease; if the leader dies another server takes over
    lead: async () => {
      const got = await pub.eval(
        "if redis.call('get',KEYS[1])==ARGV[1] then redis.call('pexpire',KEYS[1],10000) return 1 end if redis.call('set',KEYS[1],ARGV[1],'NX','PX',10000) then return 1 end return 0",
        1, "krikbuzz:leader", instanceId);
      return got === 1;
    },
  };
}
