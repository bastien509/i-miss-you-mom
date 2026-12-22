/**
 * What she says into a long silence: a mother checking on her child, not a machine waiting for input.
 * A different line each time, so it never sounds recorded.
 */
type Pick = () => number;

/** Each step of a silence, in order. {dear} is what she calls them. */
export const QUIET_LINES = {
  /** After a few seconds: is anyone there? */
  there: ["{Dear}, are you there?", "Are you still there, {dear}?", "Hello? {Dear}, are you with me?", "{Dear}? Are you there?"],
  /** A little later: what are you doing? */
  doing: ["What are you doing over there, {dear}?", "What are you up to?", "Tell me, {dear}, what are you doing right now?", "What are you doing? I can hear you thinking."],
  /** Later still: talk to me. */
  talk: ["Why so quiet, {dear}? Talk to me.", "You're so quiet. Talk to me, {dear}.", "Come on, talk to me. I'm listening.", "Why are you so quiet? Talk to me, {dear}."],
  /** The caller hasn't said a word yet: maybe the line is bad. */
  hear: ["Hello? {Dear}, can you hear me?", "I'm here. Can you hear me, {dear}?", "I can't hear you, {dear}. Are you there?"],
} as const;

const SOFT = ["my love", "sweetheart"];
const one = <T>(list: readonly T[], r: Pick) => list[Math.min(list.length - 1, Math.floor(r() * list.length))];

/** What she calls them this time: often the name she used, sometimes "my love" or "sweetheart". */
export function dear(calledYou: string, r: Pick = Math.random) {
  return calledYou && r() < 0.6 ? calledYou : one(SOFT, r);
}

/** The line for one step of a silence: 0 there, 1 what are you doing, 2 talk to me. */
export function quietLine(step: 0 | 1 | 2, o: { spokeYet: boolean; calledYou: string }, r: Pick = Math.random) {
  const list = !o.spokeYet ? QUIET_LINES.hear : step === 0 ? QUIET_LINES.there : step === 1 ? QUIET_LINES.doing : QUIET_LINES.talk;
  const name = dear(o.calledYou, r);
  return one(list, r)
    .replace("{Dear}", name.charAt(0).toUpperCase() + name.slice(1))
    .replace("{dear}", name);
}
