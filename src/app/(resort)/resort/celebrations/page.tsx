import type { Metadata } from "next";
import { ResortPhoto, type ResortPhotoTone } from "@/components/resort/resort-photo";
import { ResortVenueForm } from "@/components/resort/resort-venue-form";

export const metadata: Metadata = {
  title: "Celebrations",
  description: "A private lakeside lawn near Bangalore for weddings, birthdays and celebrations of every kind.",
};

const occasions: { tone: ResortPhotoTone; label: string; src?: string; title: string; copy: string }[] = [
  { tone: "lawn", label: "A wedding set up on the lawn beside the lake", title: "Weddings", copy: "Vows with the lake behind you, and a celebration that carries on beneath the trees long after the sun goes down." },
  { tone: "villa", label: "The gazebo beneath the trees", src: "/assets/resort/gazebo.jpg", title: "Birthdays", copy: "From milestone birthdays to a long, lazy lunch with family — a setting that turns the day into an occasion." },
  { tone: "night", label: "Evening settling over the lake", src: "/assets/resort/sunset-clouds.jpg", title: "Every other occasion", copy: "Engagements, anniversaries, reunions and gatherings of every kind, with the whole lawn to yourselves." },
];

// Facts still to be confirmed by the resort team are shown in [brackets].
const details = [
  ["Guests", "Up to 1,000"],
  ["Catering", "Bring the caterer of your choice; there is no in-house catering for events"],
  ["Décor and lighting", "Bring the decorator of your choice; equipment can be arranged on request at additional cost"],
  ["Timings", "The lawn is yours for the day: finish early or celebrate late into the night"],
];

export default function ResortCelebrationsPage() {
  return <>
    <section className="resort-page-hero">
      <p className="resort-eyebrow">Celebrations</p>
      <h1>Celebrate<br /><em>by the lake.</em></h1>
      <p className="resort-lead">A wide lawn at the water&apos;s edge, framed by tall trees — a private setting for weddings, birthdays and the days you want to remember.</p>
      <div className="resort-actions">
        <a className="resort-button" href="#venue-enquiry">Enquire about the venue</a>
      </div>
    </section>

    <section className="resort-section resort-chapter">
      <ResortPhoto tone="lawn" label="The lawn running down to the lake" />
      <div className="resort-chapter-copy">
        <p className="resort-eyebrow">The lakeside lawn</p>
        <h2>Room to gather, right beside the water</h2>
        <div className="resort-prose">
          <p>The lawn stretches along the lake, open to the sky and sheltered by trees on every side. By day it is bright and generous; as evening falls, the water turns silver and the lights of the city feel a long way off.</p>
          <p>It is yours alone for the occasion — no other events, no passers-by, just your guests and the quiet of the estate around you.</p>
        </div>
        <dl className="resort-details">
          {details.map(([term, value]) => <div key={term}><dt>{term}</dt><dd>{value}</dd></div>)}
        </dl>
      </div>
    </section>

    <section className="resort-section">
      <div className="resort-section-head">
        <p className="resort-eyebrow">For every occasion</p>
      </div>
      <div className="resort-card-grid">
        {occasions.map((occasion) => (
          <article className="resort-card" key={occasion.title}>
            <ResortPhoto tone={occasion.tone} label={occasion.label} src={occasion.src} />
            <h3>{occasion.title}</h3>
            <p>{occasion.copy}</p>
          </article>
        ))}
      </div>
    </section>

    <section className="resort-section resort-note">
      <p className="resort-eyebrow">Close, yet apart</p>
      <p className="resort-note-text">A short way from Bangalore, so every guest can arrive with ease — and far enough that the whole day feels like an escape.</p>
    </section>

    <section className="resort-section resort-enquire" id="venue-enquiry">
      <div className="resort-enquire-head">
        <p className="resort-eyebrow">Enquire about the venue</p>
        <h2>Tell us about <em>your celebration.</em></h2>
        <p className="resort-lead">Share the occasion, a date and roughly how many guests you expect. We will reply personally with availability and everything you need to plan the day.</p>
      </div>
      <ResortVenueForm />
    </section>
  </>;
}
