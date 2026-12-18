import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Cormorant_Garamond } from "next/font/google";
import { ResortFooter } from "@/components/resort/resort-footer";
import { ResortHeader } from "@/components/resort/resort-header";
import { ResortMotion } from "@/components/resort/resort-motion";
import { RESORT_INDEXABLE, RESORT_ORIGIN } from "@/lib/resort/site";
import "./resort.css";

const resortSerif = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["300", "400", "500"],
  style: ["normal", "italic"],
  variable: "--font-resort-serif",
});

export const metadata: Metadata = {
  title: { default: "The Lake Shore by One Club", template: "%s | The Lake Shore" },
  description: "Eighteen acres of tall trees and still water near Bangalore. The Lake Shore is the flagship resort of One Club.",
  metadataBase: new URL(RESORT_ORIGIN),
  icons: { icon: "/assets/oneclub-logo-silver-transparent.png" },
  openGraph: {
    type: "website",
    siteName: "The Lake Shore by One Club",
    locale: "en_IN",
    images: [{ url: "/assets/resort/lake-at-dusk.jpg", alt: "The lake at dusk, framed by trees and tall grass" }],
  },
  robots: RESORT_INDEXABLE ? undefined : { index: false, follow: false },
};

export default function ResortLayout({ children }: { children: ReactNode }) {
  return (
    <div className={`resort ${resortSerif.variable}`}>
      <ResortHeader />
      <main>{children}</main>
      <ResortFooter />
      <ResortMotion />
    </div>
  );
}
