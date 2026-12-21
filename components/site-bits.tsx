import Link from "next/link";

export function Footer() {
  return (
    <footer className="flex flex-wrap items-baseline justify-between gap-x-10 gap-y-4 bg-primary px-5 py-10 text-primary-foreground md:px-12">
      <p className="max-w-2xl">
        If you are thinking about ending your life, call or text <a className="font-semibold underline underline-offset-4" href="tel:988">988</a> in the US and Canada, or find a number near you at{" "}
        <a className="font-semibold underline underline-offset-4" href="https://findahelpline.com" rel="noreferrer">findahelpline.com</a>.
      </p>
      <Link href="/privacy" className="font-semibold underline underline-offset-4">Privacy and care</Link>
    </footer>
  );
}
export function Row({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <li className="grid gap-x-8 gap-y-1 border-t-2 border-border py-6 sm:grid-cols-[1fr_1.35fr]">
      <h3 className="text-2xl leading-tight font-semibold">{title}</h3>
      <div className="text-muted-foreground">{children}</div>
    </li>
  );
}
export function Section({ title, id, intro, children, dark }: { title: string; id?: string; intro?: React.ReactNode; children: React.ReactNode; dark?: boolean }) {
  return (
    <section id={id} className={`grid gap-x-12 gap-y-10 px-5 py-20 md:px-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:py-28 ${dark ? "bg-primary text-primary-foreground" : ""}`}>
      <div>
        <h2 className="text-4xl leading-none font-bold tracking-[-0.035em] md:text-5xl xl:text-6xl">{title}</h2>
        {intro && <div className={`mt-5 max-w-md ${dark ? "text-background" : "text-muted-foreground"}`}>{intro}</div>}
      </div>
      <div>{children}</div>
    </section>
  );
}
