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
export const family = {
  ...emptyDetails, id: "test", herName: "Ellen", calledHer: "Mom", calledYou: "Bean", goodbye: "Mind how you go, Bean.",
  memories: MEMORIES.map((text, i) => ({ id: String(i), text, judges: true })),
} as unknown as Memorial;
