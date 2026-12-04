import type { Metadata } from "next";
import Image from "next/image";
import { ResortPhoto } from "@/components/resort/resort-photo";
import { getResortLinks } from "@/lib/resort/site";

export const metadata: Metadata = {
  title: { absolute: "One Club Resort — a forest, kept quiet" },
};

const estate = [
  { tone: "canopy", label: "The canopy at first light", title: "The canopy", copy: "Tall, old trees left to grow as they please, closing overhead into a green roof." },
  { tone: "lake", label: "Morning mist on the lake", title: "The lakes", copy: "Still water in the heart of the estate, silvered with mist in the early morning." },
  { tone: "villa", label: "The villa at dusk", title: "The villa", copy: "A private villa among the trees, open to guests while the estate is restored." },
] as const;

export default async function ResortHomePage() {
  const links = await getResortLinks();
  return <>
    <section className="resort-hero">
      <ResortPhoto className="resort-hero-photo" tone="canopy" label="Looking up through the canopy at first light" priority />
      <div className="resort-hero-copy">
        <p className="resort-eyebrow">One Club Resort · Bangalore</p>
        <h1>A forest,<br /><em>kept quiet.</em></h1>
        <p className="resort-lead">Eighteen acres of old trees and still water, close to the city and a world away from it.</p>
        <div className="resort-actions">
          <a className="resort-button" href={links.page("/enquire")}>Plan a stay</a>
          <a className="resort-button resort-button-ghost" href={links.page("/estate")}>Explore the estate</a>
        </div>
      </div>
    </section>

    <section className="resort-section resort-intro">
      <p className="resort-eyebrow">The flagship of One Club</p>
      <div className="resort-split">
        <h2>Step through the gate and <em>the city falls away.</em></h2>
        <div className="resort-prose">
          <p>One Club Resort sits on eighteen acres where the trees have been left to grow tall. Paths wind beneath them towards still lakes, and the noise of Bangalore is left at the gate.</p>
          <p>It is a place to slow down: to walk under the canopy, sit by the water and let the day pass unhurried.</p>
        </div>
      </div>
    </section>

    <section className="resort-section">
      <div className="resort-section-head">
        <p className="resort-eyebrow">The estate</p>
        <a className="resort-text-link" href={links.page("/estate")}>See the estate</a>
      </div>
      <div className="resort-card-grid">
        {estate.map((item) => (
          <article className="resort-card" key={item.title}>
            <ResortPhoto tone={item.tone} label={item.label} />
            <h3>{item.title}</h3>
            <p>{item.copy}</p>
          </article>
        ))}
      </div>
    </section>

    <section className="resort-section resort-note">
      <p className="resort-eyebrow">Being restored</p>
      <p className="resort-note-text">Work is under way across the grounds to bring the estate back to life — carefully, and without hurrying the trees. We will share more as each part opens.</p>
    </section>

    <section className="resort-section">
      <div className="resort-membership">
        <Image src="/assets/oneclub-logo-gold-transparent.png" alt="One Club" width={2113} height={1657} />
        <div>
          <p className="resort-eyebrow resort-eyebrow-gold">Part of One Club</p>
          <h2>A private club, <em>with a forest of its own.</em></h2>
          <p>One Club Resort is the flagship property of One Club, an invitation-led membership club in Bangalore.</p>
          <a className="resort-button resort-button-gold" href={links.main("/membership")}>About membership</a>
        </div>
      </div>
    </section>

    <section className="resort-section resort-closing">
      <h2>Come and <em>stay a while.</em></h2>
      <a className="resort-button" href={links.page("/enquire")}>Plan a stay</a>
    </section>
  </>;
}
