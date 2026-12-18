import type { Metadata } from "next";
import { ResortEnquiryForm } from "@/components/resort/resort-enquiry-form";
import { ResortGallery, type ResortGallerySlide } from "@/components/resort/resort-gallery";

export const metadata: Metadata = {
  title: "Stay",
  description: "Stay in the villa at The Lake Shore, among the trees near Bangalore.",
};

// Facts still to be confirmed by the resort team are shown in [brackets].
// The villa from outside first, then a room-by-room look inside.
const villaPhotos: ResortGallerySlide[] = [
  { src: "/assets/resort/villa-garden.jpg", label: "The villa behind its garden, framed by trees" },
  { src: "/assets/resort/villa-hall.jpg", label: "The long hall, with the round dining table beneath the far windows" },
  { src: "/assets/resort/villa-dining.jpg", label: "The dining room, with a round table, carved chairs and an old dresser by the windows" },
  { src: "/assets/resort/villa-sitting-room.jpg", label: "The sitting room, with leather armchairs and two sofas by the windows" },
  { src: "/assets/resort/villa-lounge.jpg", label: "A corner of the lounge, with a sofa, a low table and armchairs" },
  { src: "/assets/resort/villa-bedroom-1.jpg", label: "A bedroom with a carved wooden bed and a painting above it" },
  { src: "/assets/resort/villa-bedroom-2.jpg", label: "A bedroom with a double bed, a red quilt and a blue armchair" },
  { src: "/assets/resort/villa-bedroom-3.jpg", label: "A bedroom with a double bed, a grey throw and a blue armchair" },
];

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
      <ResortGallery tone="villa" label="Photographs of the villa" slides={villaPhotos} />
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
