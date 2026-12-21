import type { Metadata } from "next";
import { JudgesPage } from "@/components/judges-page";

export const metadata: Metadata = { title: "For the judges", robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <JudgesPage id={(await params).id} />;
}
