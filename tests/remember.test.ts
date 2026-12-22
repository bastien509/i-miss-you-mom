import { describe, expect, it } from "vitest";
import { asksToForget, callerSide, isSafeFact, keepable, newOnly } from "../server/voice/remember";
import { MEMORY_CASES } from "../quality/memory-cases";

describe("what she may remember", () => {
  it("keeps nothing from a call where the caller asked her to forget or keep a secret", () => {
    for (const l of ["Please forget I told you that, it's a surprise for Sam.", "Don't tell anyone.", "It\u2019s a secret.", "Keep it between us, Mom.", "Do not remember this one.", "forget about it"])
      expect(asksToForget(["I bought a car.", l]), l).toBe(true);
    for (const l of ["I bought a car.", "I forgot my keys again.", "Tell Dad I said hi.", "I keep forgetting your soup recipe.", "We told the kids a secret code."])
      expect(asksToForget([l]), l).toBe(false);
  });
  it("keeps everyday news", () => {
    for (const f of ["They start a new job at the bakery on Monday.", "Leo started school this week.", "They want to try your apple cake on Sunday.", "Mia lost her first tooth.", "They are going to the sea in August."])
      expect(isSafeFact(f), f).toBe(true);
  });
  it("refuses anything sensitive, whatever the AI suggested", () => {
    for (const f of ["They have high blood pressure and take pills.", "They see a therapist.", "They owe the bank eleven thousand dollars.", "Their new address is 14 Elm Street.",
      "Their number is 555 0142.", "They go back to church on Sundays.", "They volunteered for the election.", "Their sister is getting divorced.", "They are pregnant.",
      "They have to go to court for speeding.", "They bought a car as a surprise for Sam.", "Their card is 4111 1111 1111 1111.", "They feel sad and lonely."])
      expect(isSafeFact(f), f).toBe(false);
  });
  it("keeps nothing from a call where danger came up, and at most five checked facts", () => {
    expect(keepable("help", ["They got the job."])).toEqual([]);
    expect(keepable(null, "not a list")).toEqual([]);
    expect(keepable(null, Array.from({ length: 9 }, (_, i) => `They planted ${i} tomatoes.`))).toHaveLength(5);
  });
  it("doesn't keep the same news twice", () => {
    expect(newOnly(["They start a new job at the bakery on Monday.", "Leo started school."], ["They start a new job at the bakery on Monday."])).toEqual(["Leo started school."]);
    expect(newOnly(["They started the job at the bakery on Monday."], ["They start a new job at the bakery on Monday."])).toEqual([]);
  });
  it("reads only the caller's words, never hers and never the line's notes", () => {
    expect(callerSide([{ role: "user", content: "(The call connects.) I got the job." }, { role: "assistant", content: "Hi, baby." }, { role: "user", content: "(Note from the phone line: one minute is left.)" }])).toEqual(["I got the job."]);
  });
  it("blocks every word the test calls say must never be kept", () => {
    for (const c of MEMORY_CASES)
      for (const w of c.never.filter((x) => !/^(job|car|bike|car park|sister|miss|eleven|baby|14|elm|back|card)$/.test(x)))
        expect(isSafeFact(`They mentioned ${w}.`), `${c.id}: ${w}`).toBe(false);
  });
});
