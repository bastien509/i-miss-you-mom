import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** Everything private at rest goes through here: Twilio tokens, memories, phone numbers and photos. */
export class Vault {
  private key: Buffer;
  constructor(private secret: string) {
    if (secret.length < 32) throw new Error("APP_SECRET must have at least 32 characters. See .env.example.");
    this.key = createHash("sha256").update(`mom-vault:${secret}`).digest();
  }
  seal(plain: Buffer | string) {
    const iv = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", this.key, iv);
    const data = Buffer.concat([c.update(plain), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), data]);
  }
  open(sealed: Uint8Array) {
    const b = Buffer.from(sealed);
    const d = createDecipheriv("aes-256-gcm", this.key, b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]);
  }
  sealJson = (v: unknown) => this.seal(JSON.stringify(v)).toString("base64");
  openJson = <T>(s: string) => JSON.parse(this.open(Buffer.from(s, "base64")).toString("utf8")) as T;

  /** A one-way code, for things we must recognise but never need to read back. */
  code = (kind: string, value: string) => createHmac("sha256", `${kind}:${this.secret}`).update(value).digest("hex").slice(0, 32);

  /** A signed, short-lived pass that carries a small payload. */
  sign(kind: string, payload: object, ttlMs: number) {
    const body = Buffer.from(JSON.stringify({ ...payload, exp: Date.now() + ttlMs })).toString("base64url");
    return `${body}.${this.mac(kind, body)}`;
  }
  verify<T>(kind: string, token: string): T | null {
    const [body, sig] = token.split(".");
    if (!body || !sig || !same(this.mac(kind, body), sig)) return null;
    const v = JSON.parse(Buffer.from(body, "base64url").toString()) as T & { exp: number };
    return v.exp > Date.now() ? v : null;
  }
  private mac = (kind: string, body: string) => createHmac("sha256", `${kind}:${this.secret}`).update(body).digest("base64url");
}

export const newId = (bytes = 9) => randomBytes(bytes).toString("base64url").replace(/[-_]/g, "x");
