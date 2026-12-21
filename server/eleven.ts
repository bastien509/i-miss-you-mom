import { config } from "./config";

const BASE = "https://api.elevenlabs.io/v1";
const SETTINGS = { stability: 0.5, similarity_boost: 0.9, speed: 0.95 };
const auth = () => ({ "xi-api-key": config.elevenKey });

async function ok(res: Response) {
  if (res.ok) return res;
  const j = (await res.json().catch(() => null)) as { detail?: { message?: string; status?: string } } | null;
  throw new Error(`voice service ${res.status}: ${j?.detail?.status ?? ""} ${j?.detail?.message ?? ""}`.trim());
}

/** Streams a sentence as 8 kHz mu-law, the format phone lines use, so nothing has to be converted. */
export async function* speak(voiceId: string, text: string, signal: AbortSignal, before = ""): AsyncGenerator<Buffer> {
  const res = await ok(
    await fetch(`${BASE}/text-to-speech/${voiceId}/stream?output_format=ulaw_8000`, {
      method: "POST",
      headers: { ...auth(), "content-type": "application/json" },
      body: JSON.stringify({
        text, model_id: config.voiceModel, ...(before ? { previous_text: before.slice(-300) } : {}),
        voice_settings: SETTINGS,
      }),
      signal,
    }),
  );
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) yield Buffer.from(chunk);
}

/** One fixed line for the page, so nobody can make her say something of their choosing. */
export async function sample(voiceId: string, text: string) {
  const res = await ok(
    await fetch(`${BASE}/text-to-speech/${voiceId}?output_format=mp3_44100_128`, {
      method: "POST",
      headers: { ...auth(), "content-type": "application/json" },
      // The same model and settings as on the phone, so the family hears what a call will sound like.
      body: JSON.stringify({ text, model_id: config.voiceModel, voice_settings: SETTINGS }),
      signal: AbortSignal.timeout(30_000),
    }),
  );
  return Buffer.from(await res.arrayBuffer());
}

export async function cloneVoice(name: string, mp3: Buffer) {
  const form = new FormData();
  form.set("name", name);
  form.set("description", "A family member's voice, copied with the family's agreement for I miss you Mom.");
  form.set("remove_background_noise", "true");
  form.set("files", new Blob([new Uint8Array(mp3)], { type: "audio/mpeg" }), "her-voice.mp3");
  const res = await ok(await fetch(`${BASE}/voices/add`, { method: "POST", headers: auth(), body: form, signal: AbortSignal.timeout(90_000) }));
  return ((await res.json()) as { voice_id: string }).voice_id;
}
export async function deleteVoice(voiceId: string) {
  const res = await fetch(`${BASE}/voices/${voiceId}`, { method: "DELETE", headers: auth(), signal: AbortSignal.timeout(20_000) });
  if (res.status !== 404) await ok(res);
}
