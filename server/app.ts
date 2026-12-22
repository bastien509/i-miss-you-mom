import type { Duplex } from "node:stream";
import type { IncomingMessage } from "node:http";
import { Api } from "./api";
import { config } from "./config";
import { Vault } from "./crypto";
import { HttpError, json, type Req, type Res } from "./http";
import { Store } from "./store";
import { ClaudeBrain, type Brain } from "./voice/brain";
import { PhoneLine } from "./voice/line";

type Speak = ConstructorParameters<typeof PhoneLine>[2];

/** The part of the server that isn't web pages: the phone line, the API and planned calls. */
export function createApp(o: { store?: Store; brain?: Brain; speak?: Speak } = {}) {
  const store = o.store ?? new Store(config.dataDir, new Vault(config.secret));
  const line = new PhoneLine(store, o.brain ?? new ClaudeBrain(), o.speak);
  const api = new Api(store, line);

  const planned = async (now = Date.now()) => {
    for (const p of store.takeDue(now)) {
      // If the server slept through the time, a call at the wrong hour is worse than none.
      if (now - p.at > 15 * 60_000) continue;
      await line.ring(p).catch((e) => console.error("[planned]", e instanceof Error ? e.message.slice(0, 160) : "failed"));
    }
  };
  const clock = setInterval(() => void planned(), 20_000).unref();
  // Judges' calls are remembered for a week, then forgotten.
  const forget = setInterval(() => void line.memory.forgetJudges().catch(() => {}), 3_600_000).unref();

  return {
    store, line, planned,
    /** Returns false when the request is for a web page. */
    async handle(req: Req, res: Res) {
      const url = new URL(req.url ?? "/", "http://local");
      try {
        if (url.pathname === "/healthz") return json(res, 200, { ok: true, calls: line.active }), true;
        return (await line.handle(req, res, url.pathname)) || (await api.handle(req, res, url));
      } catch (e) {
        if (!(e instanceof HttpError)) console.error("[http]", url.pathname.split("/").slice(0, 3).join("/"), e instanceof Error ? e.message.slice(0, 200) : e);
        if (res.headersSent) res.end();
        else json(res, e instanceof HttpError ? e.status : 500, { error: e instanceof HttpError ? e.message : "Something went wrong on our side. Please try again." });
        return true;
      }
    },
    upgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
      if (!req.url?.startsWith("/voice/stream/")) return false;
      line.upgrade(req, socket, head);
      return true;
    },
    close() {
      clearInterval(clock);
      clearInterval(forget);
      line.close();
      store.close();
    },
  };
}
