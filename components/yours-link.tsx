"use client";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useLastPage } from "@/lib/last-page";

/** Leads a family back to the page they made, and everyone else to making one. */
export function YoursLink({ className }: { className?: string }) {
  const id = useLastPage();
  return <Link href={id ? `/m/${id}` : "/yours"} className={className}>{id ? "Her page" : "Make it yours"}</Link>;
}
export function YoursButton() {
  const id = useLastPage();
  return (
    <div className="flex flex-wrap gap-3">
      <Button variant="call" size="big" nativeButton={false} render={<Link href={id ? `/m/${id}` : "/yours"} />}>{id ? "Open her page" : "Make yours"}</Button>
      {id && <Button variant="line" size="big" nativeButton={false} render={<Link href={`/m/${id}#memories`} />}>Add a memory</Button>}
    </div>
  );
}
