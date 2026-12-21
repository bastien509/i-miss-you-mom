import type { IncomingMessage, ServerResponse } from "node:http";

export type Req = IncomingMessage;
export type Res = ServerResponse;
export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}
export const json = (res: Res, status: number, body: unknown, headers: Record<string, string> = {}) =>
  void res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", ...headers }).end(JSON.stringify(body));
export const sendXml = (res: Res, body: string) => void res.writeHead(200, { "content-type": "text/xml" }).end(body);

export async function raw(req: Req, max: number) {
  if (Number(req.headers["content-length"] ?? 0) > max) throw new HttpError(413, "This file is too big.");
  const parts: Buffer[] = [];
  let n = 0;
  for await (const c of req) {
    n += (c as Buffer).length;
    if (n > max) throw new HttpError(413, "This file is too big.");
    parts.push(c as Buffer);
  }
  return Buffer.concat(parts);
}
export const form = async (req: Req) => Object.fromEntries(new URLSearchParams((await raw(req, 64_000)).toString())) as Record<string, string>;
export async function body(req: Req) {
  // Only JSON is accepted, which other websites can't send here without permission.
  if (!String(req.headers["content-type"]).startsWith("application/json")) throw new HttpError(415, "Expected JSON.");
  try {
    const v = JSON.parse((await raw(req, 200_000)).toString()) as unknown;
    if (v && typeof v === "object" && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch (e) {
    if (e instanceof HttpError) throw e;
  }
  throw new HttpError(400, "We couldn't read that.");
}
export const cookie = (req: Req, name: string) =>
  (req.headers.cookie ?? "").split(/;\s*/).find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1) ?? "";

const hits = new Map<string, { n: number; until: number }>();
/** Small limits per visitor for anything that costs money or could be guessed. */
export function limit(req: Req, what: string, max: number, ms = 600_000) {
  const ip = String(req.headers["x-real-ip"] ?? req.socket.remoteAddress ?? "");
  const k = `${what}:${ip}`;
  const now = Date.now();
  if (hits.size > 10_000) for (const [key, h] of hits) if (h.until < now) hits.delete(key);
  const h = hits.get(k);
  if (!h || h.until < now) return void hits.set(k, { n: 1, until: now + ms });
  if (++h.n > max) throw new HttpError(429, "That's a lot of tries. Please wait a few minutes.");
}
