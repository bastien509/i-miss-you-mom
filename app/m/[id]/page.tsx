import type { Metadata } from "next";
import { FamilyPage } from "@/components/family-page";

export const metadata: Metadata = { title: "Her page", robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <FamilyPage id={(await params).id} />;
}
