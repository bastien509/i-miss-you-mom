import type { Metadata } from "next";
import Link from "next/link";
import { Footer, Row, Section } from "@/components/site-bits";

export const metadata: Metadata = { title: "Privacy and care" };

export default function Privacy() {
  return (
    <>
      <header className="px-5 py-5 font-semibold md:px-12 md:py-7"><Link href="/" className="underline-offset-4 hover:underline">I miss you Mom</Link></header>
      <main id="main">
        <h1 className="px-5 pt-14 text-5xl leading-[0.95] font-bold tracking-[-0.04em] md:px-12 md:text-7xl">Privacy and care</h1>
        <Section title="The call">
          <ul>
            <Row title="Nothing is recorded">We keep no recording and no transcript. We keep when a call happened, how long it lasted and how it ended, under a code instead of your phone number.</Row>
            <Row title="Who handles it">Twilio carries the call and turns speech into words. Claude, by Anthropic, reads the words and the family&apos;s memories to answer. ElevenLabs speaks the answer. Each works under its own privacy terms.</Row>
            <Row title="She is an AI, and we say so">This site says it before you call. Someone who dials the number without seeing the site hears one short sentence first. If you sincerely ask her, she tells the truth.</Row>
            <Row title="It has limits on purpose">Ten minutes for a call and twenty minutes for a day. She never asks you to stay or to call back.</Row>
            <Row title="If you are in danger">Press zero, or just say it. Her voice stops at once, and a plain voice offers to connect you to the 988 Suicide and Crisis Lifeline. This is not an emergency service. In an emergency, call 911 or your local number.</Row>
          </ul>
        </Section>
        <Section title="A family's page">
          <ul>
            <Row title="Private from the start">Only someone with the private link can open it, and her line answers only the phones you add.</Row>
            <Row title="Encrypted">Photos, memories, phone numbers and Twilio keys are encrypted on our server. We don&apos;t keep the recording you upload. ElevenLabs keeps it with the voice until you delete the page.</Row>
            <Row title="Yours to delete">One button deletes the voice copy, the photos and the memories, and gives your Twilio number back.</Row>
            <Row title="Your promise">Only use the voice and photos of your own mother or a family member who has passed away, with the family&apos;s agreement. Never use this to copy a living person, or to deceive anyone.</Row>
          </ul>
        </Section>
      </main>
      <Footer />
    </>
  );
}
