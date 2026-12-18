import type { Metadata } from "next";
import { ResortPhoto, type ResortPhotoTone } from "@/components/resort/resort-photo";
import { DAY_OUT_PACKAGES, formatRupees } from "@/lib/resort/day-out";

export const metadata: Metadata = {
  title: "Activities",
  description: "Some of the activities at The Lake Shore: a 300-metre zipline over the lake, an ATV track, kayaking, a pool, rain dance, cricket and a game room, a short way from Bangalore.",
};

const activities: { tone: ResortPhotoTone; label: string; src?: string; eyebrow: string; title: string; figure?: string; figureLabel?: string; copy: string }[] = [
  {
    tone: "lake",
    label: "Riding the zipline above the lake",
    src: "/assets/resort/zipline.jpg",
    eyebrow: "01 · The zipline",
    title: "Across the lake, end to end",
    figure: "300 m",
    figureLabel: "of line, the full length of the lake",
    copy: "Step off the platform and the water opens out beneath you, the trees sliding past on either side until you touch down on the far shore.",
  },
  {
    tone: "path",
    label: "An ATV coming down the dirt track beneath the trees",
    src: "/assets/resort/atv-track.jpg",
    eyebrow: "02 · The ATV track",
    title: "A track built to be driven",
    copy: "A dedicated track, laid out for ATVs and nothing else — with the room, the turns and the rough ground to let them run wild.",
  },
  {
    tone: "lake",
    label: "Kayaks ready at the edge of the lake",
    src: "/assets/resort/kayaks-close.jpg",
    eyebrow: "03 · Kayaking",
    title: "The lake at your own pace",
    copy: "Take a kayak out and paddle as far, or as little, as you like. Go early, while the mist still sits on the water and the estate is at its quietest.",
  },
  {
    tone: "villa",
    label: "Table tennis and foosball in the game room",
    src: "/assets/resort/game-room.jpg",
    eyebrow: "04 · The game room",
    title: "Foosball, table tennis and a rematch",
    copy: "Foosball tables and table tennis, for a lazy afternoon out of the sun or a friendly rivalry that always needs one more game.",
  },
  {
    tone: "pool",
    label: "The pool, with the villa beyond the trees",
    src: "/assets/resort/pool.jpg",
    eyebrow: "05 · The pool",
    title: "Cool water, warm afternoons",
    copy: "Spend the hottest part of the day in the pool, with the trees all around and nowhere else you need to be.",
  },
  {
    tone: "lake",
    label: "Guests at the rain dance spot",
    eyebrow: "06 · Rain dance",
    title: "Rain, whenever you want it",
    copy: "A dedicated rain dance spot for when the afternoon calls for something livelier — bring the whole group and let go.",
  },
  {
    tone: "lawn",
    label: "A game on the badminton court",
    eyebrow: "07 · Badminton",
    title: "A rally before lunch",
    copy: "The badminton court is there for a quick game before lunch, or a longer one later in the day.",
  },
  {
    tone: "path",
    label: "The cricket pitch, stumps set, on the grass beneath the palms",
    src: "/assets/resort/cricket-ground.jpg",
    eyebrow: "08 · The cricket ground",
    title: "Pick your teams",
    copy: "A cricket ground with room to play properly — gather your friends, choose sides and settle it on the field.",
  },
];

const lowestPrice = Math.min(...DAY_OUT_PACKAGES.map((pkg) => pkg.pricePerPerson));

const details = [
  ["Age and height limits", "Some adventure activities are for ages 10 and above, with a minimum height of 120–140 cm depending on the activity"],
  ["Timings", "Zipline, ATV, kayaking, sports and the game room: 10 am to 5:30 pm, join any time. Pool from 2:30 pm, rain dance from 4 pm"],
  ["Day out", `Packages from ${formatRupees(lowestPrice)} per person, excluding GST`],
  ["Staying with us", "Mention the activities you would like in your stay enquiry"],
];

export default function ResortActivitiesPage() {
  return <>
    <section className="resort-page-hero">
      <p className="resort-eyebrow">Activities</p>
      <h1>Quiet, until<br /><em>it isn&apos;t.</em></h1>
      <p className="resort-lead">Between slow mornings by the lake there is room for everything else. Here are some of the many things to do on the estate, with more being added as it is restored.</p>
      <div className="resort-actions">
        <a className="resort-button" href="/day-out">See day-out packages</a>
      </div>
    </section>

    {activities.map((activity, index) => (
      <section className={`resort-section resort-chapter${index % 2 ? " resort-chapter-reverse" : ""}`} key={activity.title}>
        <ResortPhoto tone={activity.tone} label={activity.label} src={activity.src} />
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

    <section className="resort-section resort-note">
      <p className="resort-eyebrow">Coming for the day?</p>
      <p className="resort-note-text">Three day-out packages, with meals and a full day of activities, from {formatRupees(lowestPrice)} per person.</p>
      <a className="resort-button" href="/day-out">See day-out packages</a>
    </section>
  </>;
}
