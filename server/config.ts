const num = (key: string, fallback: number) => {
  const n = Number(process.env[key]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};
const str = (key: string, fallback = "") => (process.env[key] ?? "").trim() || fallback;

export const config = {
  port: num("PORT", 4130),
  host: str("HOST", "127.0.0.1"),
  publicUrl: str("PUBLIC_URL", "http://localhost:4130").replace(/\/$/, ""),
  secret: str("APP_SECRET"),
  dataDir: str("DATA_DIR", "./data"),
  anthropicKey: str("ANTHROPIC_API_KEY"),
  /** Only needed for keys that aren't tied to a workspace. */
  anthropicWorkspace: str("ANTHROPIC_WORKSPACE_ID"),
  model: str("AI_MODEL", "claude-opus-5-5"),
  elevenKey: str("ELEVENLABS_API_KEY"),
  /** Starts speaking in about 150 ms, which is what makes a phone call feel alive. */
  voiceModel: str("VOICE_MODEL", "eleven_flash_v2_5"),
  /** For test calls only: logs how many milliseconds each answer took. Never words, numbers or names. */
  logPace: str("LOG_PACE") === "1",
  /** The memorial shown on the home page. */
  featured: str("FEATURED_MEMORIAL"),
  maxCallMinutes: num("MAX_CALL_MINUTES", 10),
  maxCallerMinutes: num("MAX_CALLER_MINUTES_PER_DAY", 20),
  maxTotalMinutes: num("MAX_TOTAL_MINUTES_PER_DAY", 240),
  maxConcurrent: num("MAX_CONCURRENT_CALLS", 6),
  /** Each family voice takes one of the slots on the ElevenLabs plan. */
  maxVoices: num("MAX_FAMILY_VOICES", 15),
};
