/** Measures how fast a voice starts speaking on a phone line: npm run voice-check -- <voice id> */
import { writeFileSync } from "node:fs";
import { speak } from "../server/eleven";
const [voice, out] = process.argv.slice(2);
for (const text of ["Hi. It's me.", "Take your time. I'm listening."]) {
  const t = Date.now();
  let first = 0;
  const parts: Buffer[] = [];
  for await (const c of speak(voice, text, AbortSignal.timeout(20_000))) {
    first ||= Date.now() - t;
    parts.push(c);
  }
  const all = Buffer.concat(parts);
  console.log(`first sound ${first} ms, ${(all.length / 8000).toFixed(1)} s of speech`);
  if (out) writeFileSync(out, all);
}
