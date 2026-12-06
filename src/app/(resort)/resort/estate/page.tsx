import type { Metadata } from "next";
import { ResortPhoto, type ResortPhotoTone } from "@/components/resort/resort-photo";

export const metadata: Metadata = {
  title: "The estate",
  description: "Eighteen acres of trees, a lake and quiet paths near Bangalore.",
};

const chapters: { tone: ResortPhotoTone; label: string; src?: string; eyebrow: string; title: string; copy: string[] }[] = [
  {
    tone: "canopy",
    label: "Tall trees on the estate",
    src: "/assets/resort/tall-trees.jpg",
    eyebrow: "01 · The canopy",
    title: "Left to the trees",
    copy: [
      "Much of the estate is given over to trees. They have had years to grow undisturbed, and now close overhead into a green roof that keeps the paths cool and shaded.",
      "A few minutes in from the gate, the city already feels a long way off.",
    ],
  },
  {
    tone: "lake",
    label: "A lone tree and kayaks at the edge of the lake in the evening",
    src: "/assets/resort/lake-tree-kayaks.jpg",
    eyebrow: "02 · The lake",
    title: "Still water",
    copy: [
      "The lake lies at the heart of the estate. Early in the morning a fine mist sits on the water; by evening it holds the reflection of the trees.",
    ],
  },
  {
    tone: "path",
    label: "A path running between tall trees",
    src: "/assets/resort/tree-lined-path.jpg",
    eyebrow: "03 · The paths",
    title: "Paths through the estate",
    copy: [
      "Paths wind through the grounds, between the trees and down towards the water — the easiest way to slow down and take in the whole estate on foot.",
    ],
  },
  {
    tone: "night",
    label: "Dusk settling over the lake",
    src: "/assets/resort/sunset-lake.jpg",
    eyebrow: "04 · After dark",
    title: "Quiet nights",
    copy: [
      "Away from the city's lights, the nights are dark and quiet, with moonlight through the branches and little to hear but the breeze.",
    ],
  },
];

export default function ResortEstatePage() {
  return <>
    <section className="resort-page-hero">
      <p className="resort-eyebrow">The estate</p>
      <h1>Eighteen acres,<br /><em>left to the trees.</em></h1>
      <p className="resort-lead">Tall trees, a lake and quiet paths, a short way from Bangalore.</p>
    </section>

    {chapters.map((chapter, index) => (
      <section className={`resort-section resort-chapter${index % 2 ? " resort-chapter-reverse" : ""}`} key={chapter.title}>
        <ResortPhoto tone={chapter.tone} label={chapter.label} src={chapter.src} />
        <div className="resort-chapter-copy">
          <p className="resort-eyebrow">{chapter.eyebrow}</p>
          <h2>{chapter.title}</h2>
          <div className="resort-prose">{chapter.copy.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}</div>
        </div>
      </section>
    ))}

    <section className="resort-section resort-note">
      <p className="resort-eyebrow">Being restored</p>
      <p className="resort-note-text">The estate is being brought back to life one part at a time. For now, guests stay in the villa while work continues across the grounds.</p>
      <a className="resort-text-link" href="/stay">About staying</a>
    </section>
  </>;
}
