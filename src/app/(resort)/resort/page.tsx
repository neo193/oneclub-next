import type { Metadata } from "next";
import Image from "next/image";
import { ResortPhoto } from "@/components/resort/resort-photo";
import { ONE_CLUB_HOME } from "@/lib/resort/site";

export const metadata: Metadata = {
  title: { absolute: "The Lake Shore by One Club — close to the city, a world apart" },
};

const estate = [
  { tone: "canopy", label: "Tall trees on the estate", src: "/assets/resort/tall-trees.jpg", title: "The canopy", copy: "Tall, old trees left to grow as they please, closing overhead into a green roof." },
  { tone: "lake", label: "Reeds at the edge of the lake", src: "/assets/resort/lake-reeds.jpg", title: "The lake", copy: "Still water at the heart of the estate, silvered with mist in the early morning." },
  { tone: "villa", label: "The villa above the lawn", src: "/assets/resort/villa-lawn.jpg", title: "The villa", copy: "A private villa among the trees, open to guests while the estate is restored." },
] as const;

export default function ResortHomePage() {
  return <>
    <section className="resort-hero">
      <ResortPhoto className="resort-hero-photo" tone="lake" label="The lake at dusk, framed by trees and tall grass" src="/assets/resort/lake-at-dusk.jpg" sizes="100vw" priority />
      <div className="resort-hero-copy">
        <p className="resort-eyebrow">The Lake Shore by One Club · Bangalore</p>
        <h1>Close to the city.<br /><em>A world apart.</em></h1>
        <p className="resort-lead">Eighteen acres of tall trees and still water, a short way from Bangalore — and far enough to leave it all behind.</p>
        <div className="resort-actions">
          <a className="resort-button" href="/enquire">Enquire now</a>
          <a className="resort-button resort-button-ghost" href="/estate">Explore the estate</a>
        </div>
      </div>
    </section>

    <section className="resort-section resort-intro">
      <p className="resort-eyebrow">The flagship of One Club</p>
      <div className="resort-split">
        <h2>Step through the gate and <em>the city falls away.</em></h2>
        <div className="resort-prose">
          <p>The Lake Shore sits on eighteen acres where the trees have been left to grow tall. Paths wind beneath them down to the lake, and the noise of Bangalore is left at the gate.</p>
          <p>It is a place to slow down: to walk under the canopy, sit by the water and let the day pass unhurried.</p>
        </div>
      </div>
    </section>

    <section className="resort-section">
      <div className="resort-section-head">
        <p className="resort-eyebrow">The estate</p>
        <a className="resort-text-link" href="/estate">See the estate</a>
      </div>
      <div className="resort-card-grid">
        {estate.map((item) => (
          <article className="resort-card" key={item.title}>
            <ResortPhoto tone={item.tone} label={item.label} src={item.src} />
            <h3>{item.title}</h3>
            <p>{item.copy}</p>
          </article>
        ))}
      </div>
    </section>

    <section className="resort-section resort-chapter">
      <ResortPhoto tone="lawn" label="The lawn beside the lake, set for a celebration" />
      <div className="resort-chapter-copy">
        <p className="resort-eyebrow">Celebrations</p>
        <h2>A lawn by the lake, <em>for the days that matter.</em></h2>
        <div className="resort-prose">
          <p>Host a wedding, a birthday or any celebration on a private lawn at the water&apos;s edge, with tall trees all around and the city left far behind.</p>
        </div>
        <a className="resort-text-link" href="/celebrations">Discover the venue</a>
      </div>
    </section>

    <section className="resort-section resort-chapter resort-chapter-reverse">
      <ResortPhoto tone="lake" label="Kayaks drawn up at the edge of the lake" src="/assets/resort/kayaks-wide.jpg" />
      <div className="resort-chapter-copy">
        <p className="resort-eyebrow">Activities</p>
        <h2>Quiet, until <em>it isn&apos;t.</em></h2>
        <div className="resort-prose">
          <p>Fly 300 metres over the lake on the zipline, take an ATV round a track built for it, paddle out in a kayak, cool off in the pool or settle a score in the game room. Come for the day, or stay the night.</p>
        </div>
        <a className="resort-text-link" href="/activities">See the activities</a>
      </div>
    </section>

    <section className="resort-section resort-note">
      <p className="resort-eyebrow">Being restored</p>
      <p className="resort-note-text">Work is under way across the grounds to bring the estate back to life — carefully, and without hurrying the trees. We will share more as each part opens.</p>
    </section>

    <section className="resort-section">
      <div className="resort-membership">
        <Image src="/assets/oneclub-logo-gold-transparent.png" alt="One Club" width={240} height={188} />
        <div>
          <p className="resort-eyebrow resort-eyebrow-gold">Part of One Club</p>
          <h2>A private club, <em>with an estate of its own.</em></h2>
          <p>The Lake Shore is the flagship property of One Club, an invitation-led membership club in Bangalore.</p>
          <a className="resort-button resort-button-gold" href={ONE_CLUB_HOME}>Discover One Club</a>
        </div>
      </div>
    </section>

    <section className="resort-section resort-closing">
      <h2>Come and <em>stay a while.</em></h2>
      <a className="resort-button" href="/enquire">Enquire now</a>
    </section>
  </>;
}
