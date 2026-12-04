import type { Metadata } from "next";
import { ResortPhoto } from "@/components/resort/resort-photo";
import { getResortLinks } from "@/lib/resort/site";

export const metadata: Metadata = {
  title: "Stay",
  description: "Stay in the villa at One Club Resort, among the trees near Bangalore.",
};

// Facts still to be confirmed by the resort team are shown in [brackets].
const details = [
  ["Bedrooms", "[To be confirmed]"],
  ["Guests", "[To be confirmed]"],
  ["Check-in and check-out", "[To be confirmed]"],
  ["Meals", "[To be confirmed]"],
];

export default async function ResortStayPage() {
  const links = await getResortLinks();
  return <>
    <section className="resort-page-hero">
      <p className="resort-eyebrow">Stay</p>
      <h1>The villa,<br /><em>among the trees.</em></h1>
      <p className="resort-lead">While the rest of the estate is restored, guests stay in the villa — a private house in the forest.</p>
    </section>

    <section className="resort-section resort-chapter">
      <ResortPhoto tone="villa" label="The villa at dusk, framed by trees" />
      <div className="resort-chapter-copy">
        <p className="resort-eyebrow">The villa</p>
        <h2>A private house in the forest</h2>
        <div className="resort-prose">
          <p>The villa has been kept open through the years and remains the heart of the estate today. Mornings begin with the canopy outside the window; evenings end in the quiet of the trees.</p>
        </div>
        <dl className="resort-details">
          {details.map(([term, value]) => <div key={term}><dt>{term}</dt><dd>{value}</dd></div>)}
        </dl>
      </div>
    </section>

    <section className="resort-section resort-note">
      <p className="resort-eyebrow">More to come</p>
      <p className="resort-note-text">New places to stay are planned as the estate is restored. We will share them here as they open.</p>
    </section>

    <section className="resort-section resort-closing">
      <h2>Plan <em>your stay.</em></h2>
      <a className="resort-button" href={links.page("/enquire")}>Plan a stay</a>
    </section>
  </>;
}
