import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { HttpError } from "./http";

/** Shrinks a photo and drops everything hidden in the file, such as where it was taken. */
export async function cleanPhoto(data: Buffer) {
  try {
    return await sharp(data, { limitInputPixels: 60_000_000 }).rotate().resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).webp({ quality: 84 }).toBuffer();
  } catch {
    throw new HttpError(422, "We couldn't open this photo. Please try a JPG, PNG or WebP picture.");
  }
}

function run(args: string[]) {
  return new Promise<string>((resolve, reject) => {
    const p = spawn("ffmpeg", args, { stdio: ["ignore", "ignore", "pipe"], windowsHide: true });
    let log = "";
    p.stderr.on("data", (d) => (log = (log + d).slice(-20_000)));
    const timer = setTimeout(() => p.kill("SIGKILL"), 60_000);
    p.on("error", reject);
    p.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(log);
      else reject(new Error("ffmpeg failed"));
    });
  });
}

/** Takes the chosen part of a recording or a video and keeps only its sound, three minutes at most. */
export async function voiceClip(data: Buffer, start: number, end: number) {
  const dir = await mkdtemp(join(tmpdir(), "mom-"));
  try {
    const from = join(dir, "in");
    const to = join(dir, "out.mp3");
    await writeFile(from, data);
    const length = Math.min(180, Math.max(0, end - start));
    let log: string;
    try {
      // Only plain files: a crafted playlist must not make the server open other addresses.
      log = await run(["-hide_banner", "-nostdin", "-protocol_whitelist", "file", "-format_whitelist", "mp3,wav,mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,ogg,flac,aac,amr,caf,avi", "-ss", String(start), "-i", from, "-t", String(length), "-vn", "-ac", "1", "-ar", "44100", "-b:a", "128k", to]);
    } catch {
      throw new HttpError(422, "We couldn't find sound in this file. Please try an MP3, M4A, WAV or MP4.");
    }
    const t = [...log.matchAll(/time=(\d+):(\d+):([\d.]+)/g)].at(-1);
    const seconds = t ? Number(t[1]) * 3600 + Number(t[2]) * 60 + Number(t[3]) : 0;
    if (seconds < 20) throw new HttpError(422, "We need at least 20 seconds of her voice. One or two minutes is best.");
    return { mp3: await readFile(to), seconds };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
