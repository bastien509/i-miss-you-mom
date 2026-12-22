import { describe, expect, it } from "vitest";
import { QUIET_LINES, dear, quietLine } from "../server/voice/quiet";

const seq = (...xs: number[]) => () => xs.shift() ?? 0;

describe("what she says into a silence", () => {
  it("uses the name she called them, or my love and sweetheart", () => {
    expect(dear("Bean", seq(0.1))).toBe("Bean");
    expect(dear("Bean", seq(0.9, 0))).toBe("my love");
    expect(dear("", seq(0.9))).toBe("sweetheart");
  });

  it("starts a sentence with a capital, and leaves no placeholder", () => {
    for (const step of [0, 1, 2] as const)
      for (let i = 0; i < 40; i++) {
        const line = quietLine(step, { spokeYet: true, calledYou: i % 2 ? "Bean" : "" });
        expect(line).not.toMatch(/[{}]/);
        expect(line[0]).toBe(line[0].toUpperCase());
      }
    expect(quietLine(0, { spokeYet: true, calledYou: "" }, seq(0, 0))).toBe("My love, are you there?");
  });

  it("asks if they can hear her when they haven't said a word yet", () => {
    for (let i = 0; i < 20; i++) expect(quietLine(1, { spokeYet: false, calledYou: "" })).toMatch(/hear/i);
  });

  it("varies, so it never sounds recorded", () => {
    const seen = new Set(Array.from({ length: 60 }, () => quietLine(2, { spokeYet: true, calledYou: "" })));
    expect(seen.size).toBeGreaterThan(3);
    expect(QUIET_LINES.talk.every((l) => /talk to me/i.test(l))).toBe(true);
  });
});
