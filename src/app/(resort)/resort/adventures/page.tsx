import type { Metadata } from "next";
import { ResortPhoto, type ResortPhotoTone } from "@/components/resort/resort-photo";

export const metadata: Metadata = {
  title: "Adventures",
  description: "A 300-metre zipline over the lake, a dedicated ATV track and kayaking, a short way from Bangalore.",
};

const activities: { tone: ResortPhotoTone; label: string; eyebrow: string; title: string; figure?: string; figureLabel?: string; copy: string }[] = [
  {
    tone: "lake",
    label: "Riding the zipline above the lake",
    eyebrow: "01 · The zipline",
    title: "Across the lake, end to end",
    figure: "300 m",
    figureLabel: "of line, the full length of the lake",
    copy: "Step off the platform and the water opens out beneath you, the trees sliding past on either side until you touch down on the far shore.",
  },
  {
    tone: "path",
    label: "An ATV on the dedicated track",
    eyebrow: "02 · The ATV track",
    title: "A track built to be driven",
    copy: "A dedicated track, laid out for ATVs and nothing else — with the room, the turns and the rough ground to let them run wild.",
  },
  {
    tone: "lake",
    label: "A kayak on the lake in the early morning",
    eyebrow: "03 · Kayaking",
    title: "The lake at your own pace",
    copy: "Take a kayak out and paddle as far, or as little, as you like. Go early, while the mist still sits on the water and the estate is at its quietest.",
  },
];

// Facts still to be confirmed by the resort team are shown in [brackets].
const details = [
  ["Age and height limits", "[To be confirmed]"],
  ["Timings", "[To be confirmed]"],
  ["Pricing", "[To be confirmed]"],
  ["Who can take part", "[To be confirmed]"],
];

export default function ResortAdventuresPage() {
  return <>
    <section className="resort-page-hero">
      <p className="resort-eyebrow">Adventures</p>
      <h1>Quiet, until<br /><em>it isn&apos;t.</em></h1>
      <p className="resort-lead">Between slow mornings by the lake there is room for something faster: a zipline across the water, a track built for ATVs, and kayaks to take out on the lake.</p>
    </section>

    {activities.map((activity, index) => (
      <section className={`resort-section resort-chapter${index % 2 ? " resort-chapter-reverse" : ""}`} key={activity.title}>
        <ResortPhoto tone={activity.tone} label={activity.label} />
        <div className="resort-chapter-copy">
          <p className="resort-eyebrow">{activity.eyebrow}</p>
          <h2>{activity.title}</h2>
          {activity.figure ? (
            <p className="resort-figure"><strong>{activity.figure}</strong><span>{activity.figureLabel}</span></p>
          ) : null}
          <div className="resort-prose"><p>{activity.copy}</p></div>
        </div>
      </section>
    ))}

    <section className="resort-section resort-note">
      <p className="resort-eyebrow">More on the way</p>
      <p className="resort-note-text">More activities already have their places marked out across the estate and are being built now. We will add each one here as it opens.</p>
    </section>

    <section className="resort-section">
      <div className="resort-section-head">
        <p className="resort-eyebrow">Good to know</p>
      </div>
      <dl className="resort-details resort-details-wide">
        {details.map(([term, value]) => <div key={term}><dt>{term}</dt><dd>{value}</dd></div>)}
      </dl>
    </section>

    <section className="resort-section resort-closing">
      <h2>Make a day <em>of it.</em></h2>
      <p className="resort-lead">Tell us which activities you would like to try when you enquire, and we will plan them around your stay.</p>
      <a className="resort-button" href="/enquire">Enquire now</a>
    </section>
  </>;
}
