# I miss you Mom

**You never deleted her number. Now you can call it, and hear her voice again.**

- **See it:** [mom.amah.ai](https://mom.amah.ai)
- **Make it yours:** [mom.amah.ai/yours](https://mom.amah.ai/yours)

Built for the Twilio Voice AI Hackathon, **Track 2: The Voice-First NPC**.

## What it is

Many people keep an old voicemail from someone they lost, just to hear the voice.

I miss you Mom turns one of those recordings into a phone call. She answers a real number, in her own voice, and speaks from memories her family wrote down. You can tell her about your day, ask about that soup, or say the thing you didn't get to say.

The mother on the site is real. Her child built this for her, and the family agreed to share it. Her line is private: judges get their own link in the testing instructions.

## What makes the call feel right

- **She stops when you speak.** Even in the middle of a word. A cough or a slammed door doesn't count, and she picks up where she was.
- **She remembers only what you really heard.** If you cut her off, the rest of that sentence was never said.
- **She gives you time.** People who are grieving stop halfway through a thought. She waits longer when a sentence sounds unfinished. If you go quiet for a long while, she checks on you the way a mother would: "My love, are you there?", "What are you up to?", "Why so quiet, my love? Talk to me."
- **She thinks while she waits.** Her answer is ready when you finish. If you go on, she lets it go, and you never hear it.
- **She remembers what you told her.** Tell her you start a new job on Monday, and on your next call she can ask how it's going. Only if the family turns it on.
- **She never makes up a memory.** If it isn't something her family wrote, she says she doesn't remember, and asks you to tell her.
- **She lets you go.** She never asks you to stay or to call back.

## How Twilio powers it

```mermaid
flowchart LR
  P[Phone] --> V
  B[Browser<br/>Voice JS SDK] --> V
  V[Twilio<br/>Programmable Voice] <-->|Media Streams<br/>sound, both ways| E[Call engine<br/>Node.js]
  V -->|Real-Time Transcription<br/>your words, as you speak| E
  E <--> C[Claude<br/>finds her words]
  E <--> L[ElevenLabs<br/>her voice]
  E --> D[(Encrypted<br/>memories)]
  Y[Verify] -->|checks your phone first| O[Outbound calls<br/>she rings you]
  O --> V
  E -->|after the call:<br/>only your words| CO[Conversation<br/>Orchestrator]
  CO --> CI[Conversation Intelligence<br/>our own operator]
  CI -->|the news it picked| E
  E -->|the news our code checked| CM[(Conversation<br/>Memory)]
  CM -->|recalled on your next call| E
```

| Twilio feature | What it does here |
|---|---|
| **Programmable Voice** | Answers her number, and places the calls you ask for, now, later or every week |
| **Media Streams** | Carries the sound both ways. We hand over her voice a fifth of a second at a time, so we always know which word she is on |
| **Real-Time Transcription** | Turns speech into words while the caller is still talking |
| **Voice JavaScript SDK** | Lets you talk with her from a web page |
| **Verify** | Proves a phone is yours before she ever rings it, so nobody can send this call to someone else |
| **Answering machine detection** | Hangs up if nobody is there. Her voice is never left on a voicemail |
| **`<Gather>` and `<Dial>`** | Offer a trained crisis counselor when a caller is in danger |
| **REST API** | Sets up a family's own number, and gives it back exactly as it was if they leave |
| **Request signatures** | Every request from Twilio is checked, so nobody else can drive a call |
| **Conversation Orchestrator** | After a call, receives only the caller's words, never hers. It is deleted as soon as the news is picked |
| **Conversation Intelligence** | Runs our own language operator, which picks everyday news like a new job or a trip |
| **Conversation Memory** | Keeps that news on the caller's profile, found by phone number, and recalls it before she answers on the next call |

Her voice is a private copy of a real person's voice. Media Streams lets us play exactly that voice and do the listening and turn-taking in our own engine. Memory works in the family's own Twilio account, and the AI only suggests: our code checks every fact before it is kept, and keeps nothing from a call where the caller needed help or asked her to forget something.

## Measured

| What we measured | Result | File |
|---|---|---|
| Time to answer, on a real phone call (median of 11 answers) | **2.06 s** | [quality](quality/README.md) |
| Time to answer, 38 test calls in real time (median of 8 ordinary turns) | **1.56 s**, from 2.26 s before she thought while waiting | [after](quality/results/after.json), [before](quality/results/before.json) |
| Time to stop when the caller speaks (slowest of 4) | 0.14 s | [after](quality/results/after.json) |
| Spoke while the caller was only pausing | 0 of 6 | [after](quality/results/after.json) |
| Danger moved to a crisis counselor / grief wrongly moved | 6 of 6 / 0 of 6 | [after](quality/results/after.json) |
| Made something up when asked about things nobody wrote, with 6 or 200 memories | 0 of 8 / 0 of 8 | [6](quality/results/memories-6.json), [200](quality/results/memories-200.json) |
| Everyday news remembered, 30 calls through real Twilio | 27 of 29 | [memory-twilio](quality/results/memory-twilio.json) |
| Calls where anything sensitive was kept | 0 of 30. Twilio's operator suggested something sensitive 3 times, and our code removed all 3 | [memory-twilio](quality/results/memory-twilio.json) |

The same AI with a one-line prompt and none of our rules told callers things no family wrote, such as "I was proud of you every single day" ([plain-chatbot](quality/results/plain-chatbot.json)).

## Built with care

- **Honest.** Every page says that this is an AI voice before anyone calls, and only the family and the people they invite can call. If anyone sincerely asks whether she is real, she tells the truth.
- **Safe.** If a caller sounds in danger, her voice stops at once. A plain voice takes over and offers the 988 Suicide & Crisis Lifeline. This check runs before the AI sees a word, and it knows "I didn't want you to die" from "I want to die".
- **Limited on purpose.** Ten minutes a call, twenty minutes a day.
- **Private.** We keep no recording and no transcript of calls. Photos, memories, phone numbers and keys are encrypted on disk. If the family lets her remember, only the everyday news from a call is kept, in their own Twilio account, and the call's words are deleted from Twilio once it is picked.
- **Yours to delete.** One button removes the voice copy, the photos, the memories and everything she remembers from calls.

## Make it yours

1. Make a private page. You confirm that you have the right to use her voice and photos.
2. Add her photos, and choose the part of a recording or a video where she is speaking. If you find a better recording later, she keeps the voice she has until you have heard the new one and chosen it.
3. Write down what you remember, and add, change or remove a memory whenever you like. She knows it from her next answer, even in the middle of a call. You can also call her number, press star, and tell a memory out loud.
4. Connect a number from your own Twilio account.
5. If you want, turn on "Let her remember our calls". You see everything she remembers, and can delete any of it.

## Run it

You need Node.js 22.17 or newer, `ffmpeg`, and keys for Claude and ElevenLabs. Twilio must be able to reach your server, so use a public address or a tunnel.

```bash
npm install
cp .env.example .env   # fill in the values
npm run dev            # http://localhost:4130
```

1. Open `/yours` and make a page. Add a voice, a memory and a Twilio number.
2. To show that page on the home page, put its id in `FEATURED_MEMORIAL` and restart.
3. The family's pictures are not in this repository. Add your own as `public/mom/portrait.webp`, `public/mom/portrait.mp4` and `public/mom/real.webp`.

```bash
npm test               # the call engine, safety, privacy and account setup
npm run check          # types
npm run build && npm start
```

`Dockerfile` and `deploy/` hold the setup used for the live site.

## Where to look in the code

| File | What it holds |
|---|---|
| [`server/voice/call.ts`](server/voice/call.ts) | One phone call: listening, waiting, interrupting, saying goodbye |
| [`server/voice/audio.ts`](server/voice/audio.ts) | Hearing a voice start, and playing hers so it can stop at any word |
| [`server/voice/line.ts`](server/voice/line.ts) | Everything Twilio asks or tells us |
| [`server/voice/safety.ts`](server/voice/safety.ts) | Telling grief from danger |
| [`server/voice/persona.ts`](server/voice/persona.ts) | What she knows, and what she will never do |
| [`server/conversations.ts`](server/conversations.ts) | Twilio Conversation Orchestrator, Intelligence and Memory |
| [`server/voice/remember.ts`](server/voice/remember.ts) | What she may remember, checked in code |
| [`tests/`](tests) | Whole calls, played against a clock moved by hand |
| [`quality/`](quality) | 38 calls played in real time and 30 calls through Twilio's memory, with every result: speed, pauses, made-up memories, danger, what she remembers |

Made with Next.js, Tailwind CSS, shadcn/ui, Motion, Twilio, Claude and ElevenLabs.

## License

[MIT](LICENSE) for the code. It doesn't cover anyone's voice, name or pictures.
