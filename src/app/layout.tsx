import type { Metadata } from "next";
import { DM_Sans, Playfair_Display } from "next/font/google";
import { AuthHashHandler } from "@/components/auth/auth-hash-handler";
import { ToastProvider } from "@/components/ui/toast-provider";
import "./globals.css";

const sans = DM_Sans({ subsets: ["latin"], variable: "--font-sans" });
const serif = Playfair_Display({ subsets: ["latin"], variable: "--font-serif" });

export const metadata: Metadata = {
  title: { default: "One Club", template: "%s | One Club" },
  description: "A private membership community built around meaningful access.",
  icons: { icon: "/assets/oneclub-logo-gold-transparent.png" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      <body className={`${sans.variable} ${serif.variable}`}><ToastProvider><AuthHashHandler />{children}</ToastProvider></body>
    </html>
  );
}


