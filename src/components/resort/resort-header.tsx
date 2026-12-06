import Image from "next/image";
import { ResortNav } from "@/components/resort/resort-nav";
import { ONE_CLUB_HOME } from "@/lib/resort/site";

export function ResortHeader() {
  return (
    <header className="resort-header">
      {/* Plain links on purpose: on the resort domain "/" is the resort home, rewritten by src/proxy.ts. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a className="resort-brand" href="/" aria-label="The Lake Shore by One Club, home">
        <Image src="/assets/oneclub-logo-silver-transparent.png" alt="" width={116} height={97} priority />
        <span>The Lake Shore</span>
      </a>
      <ResortNav membershipHref={ONE_CLUB_HOME} />
    </header>
  );
}
