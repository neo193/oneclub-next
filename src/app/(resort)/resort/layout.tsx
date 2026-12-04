import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Cormorant_Garamond } from "next/font/google";
import { ResortFooter } from "@/components/resort/resort-footer";
import { ResortHeader } from "@/components/resort/resort-header";
import { getResortLinks, RESORT_INDEXABLE } from "@/lib/resort/site";
import "./resort.css";

const resortSerif = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["300", "400", "500"],
  style: ["normal", "italic"],
  variable: "--font-resort-serif",
});

export const metadata: Metadata = {
  title: { default: "One Club Resort", template: "%s | One Club Resort" },
  description: "Eighteen acres of old trees and still water near Bangalore. The flagship resort of One Club.",
  icons: { icon: "/assets/oneclub-logo-silver-transparent.png" },
  robots: RESORT_INDEXABLE ? undefined : { index: false, follow: false },
};

export default async function ResortLayout({ children }: { children: ReactNode }) {
  const links = await getResortLinks();
  return (
    <div className={`resort ${resortSerif.variable}`}>
      <ResortHeader links={links} />
      <main>{children}</main>
      <ResortFooter links={links} />
    </div>
  );
}
