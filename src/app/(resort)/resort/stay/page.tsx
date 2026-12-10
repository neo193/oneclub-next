import type { Metadata } from "next";
import { ResortEnquiryForm } from "@/components/resort/resort-enquiry-form";
import { ResortPhoto } from "@/components/resort/resort-photo";

export const metadata: Metadata = {
  title: "Stay",
  description: "Stay in the villa at The Lake Shore, among the trees near Bangalore.",
};

// Facts still to be confirmed by the resort team are shown in [brackets].
const details = [
  ["Bedrooms", "3"],
  ["Guests", "Two adults per bedroom, with extra beds available on request"],
  ["Check-in and check-out", "Check-in from 11 am · check-out by 10 am"],
  ["Meals", "Breakfast, lunch, evening snacks with high tea, and dinner are included"],
];

export default function ResortStayPage() {
  return <>
    <section className="resort-page-hero">
      <p className="resort-eyebrow">Stay</p>
      <h1>The villa,<br /><em>among the trees.</em></h1>
      <p className="resort-lead">While the rest of the estate is restored, guests stay in the villa — a private house among the trees.</p>
      <div className="resort-actions">
        <a className="resort-button" href="#stay-enquiry">Enquire about a stay</a>
      </div>
    </section>

    <section className="resort-section resort-chapter">
      <ResortPhoto tone="villa" label="The villa behind its garden, framed by trees" src="/assets/resort/villa-garden.jpg" />
      <div className="resort-chapter-copy">
        <p className="resort-eyebrow">The villa</p>
        <h2>A house of your own on the estate</h2>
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

    <section className="resort-section resort-enquire" id="stay-enquiry">
      <div className="resort-enquire-head">
        <p className="resort-eyebrow">Enquire about a stay</p>
        <h2>Plan <em>your stay.</em></h2>
        <p className="resort-lead">Tell us when you would like to stay and who is coming. We will reply personally with availability and the details of your stay.</p>
      </div>
      <ResortEnquiryForm />
    </section>
  </>;
}
