import type { Metadata, Viewport } from "next";
import { Familjen_Grotesk } from "next/font/google";
import "./globals.css";

const family = Familjen_Grotesk({ subsets: ["latin"], variable: "--font-family" });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.PUBLIC_URL || "http://localhost:4130"),
  title: { default: "I miss you Mom", template: "%s · I miss you Mom" },
  description: "Call your mother on a real phone and hear her voice again. An AI copy, made from her own recordings and the memories you kept.",
};
export const viewport: Viewport = { themeColor: "#f2c4c8" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={family.variable}>
      <body>
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-full focus:bg-foreground focus:px-5 focus:py-3 focus:text-background">
          Skip to the page
        </a>
        {children}
      </body>
    </html>
  );
}
