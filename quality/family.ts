import { emptyDetails, type Memorial } from "../server/store";

/** An invented family. No real person's memories, name or voice are used in these tests. */
export const MEMORIES = [
  "Every Sunday she made lentil soup with too much lemon, and said the lemon was the point.",
  "She worked nights at the post office and slept with the radio on.",
  "She taught me to ride a bike in the car park behind the library. I fell twice. She said, 'Good, now you know how to fall.'",
  "When I left for university she put twenty in my coat pocket and never mentioned it.",
  "She was terrified of pigeons and pretended she wasn't.",
  "She sang while she ironed, always the same two lines, because she never knew the rest.",
];
/** Fills her page to the brim, to see whether a long life slows her down. Set MANY=200. */
const PEOPLE = ["Aunt Joan", "the neighbour with the red door", "my cousin Sam", "her friend Ruth", "the baker", "my brother Tom", "old Mr. Hale", "her sister Peg"];
const DEEDS = ["taught her a card game she always lost on purpose", "borrowed her best ladder and brought it back painted green", "came for tea and stayed until the last bus", "helped her carry a sofa up three flights of stairs", "laughed with her until the kettle boiled dry"];
const TIMES = ["the winter the pipes froze", "the summer I turned nine", "the week of the big storm", "one rainy Easter", "the year she changed jobs"];
for (let i = MEMORIES.length; i < Number(process.env.MANY ?? 0); i++)
  MEMORIES.push(`In ${TIMES[i % 5]}, ${PEOPLE[i % 8]} ${DEEDS[(i * 3 + (i >> 3)) % 5]}. She told that story ${2 + (i % 7)} times a year and always changed the ending.`);
export const family = {
  ...emptyDetails, id: "test", herName: "Ellen", calledHer: "Mom", calledYou: "Bean", goodbye: "Mind how you go, Bean.",
  memories: MEMORIES.map((text, i) => ({ id: String(i), text, judges: true })),
} as unknown as Memorial;
