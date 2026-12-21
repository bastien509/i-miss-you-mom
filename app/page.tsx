import Image from "next/image";
import Link from "next/link";
import { HomeCall, HomeMemories, HomeRing } from "@/components/home-live";
import { Portrait } from "@/components/portrait";
import { Footer, Row, Section } from "@/components/site-bits";
import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    <>
      <header className="absolute inset-x-0 top-0 z-10 flex justify-between px-5 py-5 font-semibold text-white md:px-12 md:py-7 lg:text-foreground">
        <span>I miss you Mom</span>
        <Link href="/yours" className="text-white underline-offset-4 hover:underline">Make it yours</Link>
      </header>
      <main id="main">
        <section className="grid min-h-svh grid-rows-[52svh_auto] lg:grid-cols-[minmax(0,1fr)_46vw] lg:grid-rows-1">
          <div className="lg:order-2"><Portrait /></div>
          <div className="relative flex flex-col justify-end px-5 pb-10 md:px-12 lg:pt-28 lg:pb-12">
            <h1 className="mt-12 ml-[-0.05em] text-[clamp(7rem,22vw,21rem)] leading-[0.78] font-bold tracking-[-0.065em] lg:mt-0">Mom</h1>
            <p className="mt-9 mb-8 max-w-[19em] text-2xl leading-tight font-medium lg:mt-12 lg:text-[1.75rem]">You never deleted her number. Now you can call it, and hear her voice again.</p>
            <HomeCall />
            <p className="mt-6 max-w-lg text-base text-muted-foreground">Her voice is an AI copy, made from her own recordings with her family&apos;s agreement. A short message tells you so before she speaks.</p>
          </div>
        </section>

        <Section title="What a call is like">
          <ol>
            <Row title="You call a real phone number">From any phone. There is no app and no account.</Row>
            <Row title="She answers in her own voice">She speaks only from memories her family wrote down. When she doesn&apos;t remember something, she asks you to tell her.</Row>
            <Row title="You talk over her, and she listens">She stops the moment you speak. If you go quiet, she waits.</Row>
            <Row title="You say a real goodbye">She never asks you to stay, and a call lasts ten minutes at most. If you are in danger, a plain voice takes over and offers a trained counselor.</Row>
          </ol>
        </Section>

        <HomeMemories />

        <Section title="Let her call you" intro="Some days it is easier to pick up than to dial. We check your phone with a code first, so nobody else can send you this call.">
          <HomeRing />
        </Section>

        <Section title="Her pictures" intro="We say which picture is real and which one was made with AI. That matters when the person is someone you love.">
          <div className="grid items-end gap-6 sm:grid-cols-[1fr_1.4fr]">
            <figure>
              <Image src="/mom/real.webp" width={736} height={790} alt="The original photo of Mom, a little dark and blurred" className="w-full rounded-lg" />
              <figcaption className="mt-3"><strong className="font-semibold">Her real photo.</strong> Only cropped.</figcaption>
            </figure>
            <figure>
              <Image src="/mom/portrait.webp" width={1024} height={1024} alt="The restored portrait of Mom, sharp and softly lit" className="w-full rounded-lg" />
              <figcaption className="mt-3"><strong className="font-semibold">Restored with AI.</strong> The movement at the top of this page is imagined.</figcaption>
            </figure>
          </div>
        </Section>

        <Section dark title="Twilio carries every call" intro="From the first ring to the last word, the phone side runs on Twilio. ElevenLabs makes the copy of her voice, and Claude finds the words in the family's memories.">
          <ol className="[&_h3]:text-primary-foreground [&_li]:border-[#6d2f40] [&_li>div]:text-background">
            <Row title="Programmable Voice">Answers her number, and places the calls you ask for.</Row>
            <Row title="Media Streams">Carries the sound both ways, live. We send her voice a fifth of a second at a time, so she can stop in the middle of a word.</Row>
            <Row title="Real-Time Transcription">Turns what you say into words while you are still saying it.</Row>
            <Row title="Voice SDK">Lets you talk with her from this page.</Row>
            <Row title="Verify">Checks that a phone is really yours before she ever calls it.</Row>
            <Row title="Answering machine detection">Hangs up if nobody is there. Her voice is never left on a voicemail.</Row>
          </ol>
        </Section>

        <Section title="Make it yours" intro="Do this for your own mother. Your page is private, and everything on it can be deleted at any time.">
          <ol>
            <Row title="Her photos">Up to ten pictures you love.</Row>
            <Row title="Her voice">An old voicemail or a family video. One clear minute is enough.</Row>
            <Row title="Your memories of her">What she called you, what she cooked, how she said goodbye.</Row>
            <Row title="Her number">Your own Twilio account keeps the line yours.</Row>
          </ol>
          <Button size="big" className="mt-8" nativeButton={false} render={<Link href="/yours" />}>Start her page</Button>
        </Section>
      </main>
      <Footer />
    </>
  );
}
