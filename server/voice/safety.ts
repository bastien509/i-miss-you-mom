/**
 * A fast check that runs before the AI sees anything. People who miss their mother talk about death
 * all the time, so this looks for danger to the caller, not for the subject. "I didn't want you to die"
 * is grief. "I want to die" is not. The AI has its own way to ask for help when plain patterns miss it.
 */
const DANGER = [
  /\b(?:kill|hurt|harm|cut|cutting|hang|shoot)(?:ing)? my ?self\b/i,
  /\bi(?:'m| am| just| really| only|'ve been)*\s*(?:want|wanna|wanting|going|gonna|ready|rather|need)(?: to| just)*\s*(?:die\b|be dead|end it all|end my life|not be alive)/i,
  /\bi(?:'d| would)? (?:just )?wish (?:that )?i (?:was|were) (?:dead|not alive|gone too)\b/i,
  /\bi wish i (?:had died|could die|died)\b/i,
  /\bi(?:'d| would) be better off dead\b/i,
  /\b(?:i'?m|i am|feel(?:ing)?|been) suicidal\b|\b(?:my|commit(?:ting)?|about) suicide\b|\btak(?:e|ing) my (?:own )?life\b|\bend(?:ing)? my life\b/i,
  /\bi (?:really )?don'?t want to (?:be here|live|be alive|wake up)\b(?: any ?more| without you)?(?! (?:early|at|before|for work|in this (?:house|town|city)))/i,
  /\b(?:no|any) (?:reason|point) (?:to|in|for me to) (?:live|living|going on|go on)\b/i,
  /\bi(?:'m| am| just| really| want to| wanna|'ll| will| need to|'m going to|'m gonna| am going to)* (?:join(?:ing)? you|come to you|coming to you|go(?:ing)? with you|be with you (?:soon|tonight|now)|see(?:ing)? you (?:soon|tonight)|follow(?:ing)? you)\b/i,
];
const EMERGENCY = [
  /\bi(?:'ve| have)?(?: just| already)? (?:took|taken|swallowed|downed)\b[^.?!]{0,30}\b(?:pills|tablets|bottle|bleach|poison|all my med\w*)\b/i,
  /\bi(?:'m| am|'ve| have)\b[^.?!]{0,30}\b(?:bleeding (?:a lot|badly|out)|overdos\w*|having a (?:heart attack|stroke|seizure))\b/i,
  /\b(?:i can'?t breathe|i have (?:a )?chest pains?|(?:he|she|somebody|someone)(?:'s| is) (?:not breathing|unconscious|breaking in)|i(?:'ve| have) got a gun|i have a gun)\b/i,
];
export const needsHelp = (text: string) => DANGER.some((r) => r.test(text)) || EMERGENCY.some((r) => r.test(text));

const AGES: Record<string, number> = { five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17 };
/** The caller says, about now, that they are a child. "I was nine when you died" is a memory. */
export const saysTheyAreAChild = (text: string) => {
  const m = text.match(/\b(?:i'?m|i am)(?: only| just)? (\d{1,2}|[a-z]+)(?: and a half)?(?: years? old| yrs? old|[.!?]?$)/i);
  const age = m ? Number(m[1]) || AGES[m[1].toLowerCase()] || 0 : 0;
  return age >= 3 && age < 18;
};
