import type { Metadata } from "next";
import { ResortPhoto, type ResortPhotoTone } from "@/components/resort/resort-photo";
import { getResortLinks } from "@/lib/resort/site";

export const metadata: Metadata = {
  title: "The estate",
  description: "Eighteen acres of trees, lakes and quiet paths near Bangalore.",
};

const chapters: { tone: ResortPhotoTone; label: string; eyebrow: string; title: string; copy: string[] }[] = [
  {
    tone: "canopy",
    label: "Tall trees closing overhead",
    eyebrow: "01 · The canopy",
    title: "Left to the trees",
    copy: [
      "Most of the estate is woodland. The trees here have had years to grow without interruption, and they now close overhead into a green roof that keeps the paths cool and shaded.",
      "Step a few minutes in from the gate and it is easy to forget you are anywhere near a city.",
    ],
  },
  {
    tone: "lake",
    label: "Still water at the heart of the estate",
    eyebrow: "02 · The lakes",
    title: "Still water",
    copy: [
      "Lakes lie at the heart of the estate. Early in the morning a fine mist sits on the water; by evening it holds the reflection of the trees.",
    ],
  },
  {
    tone: "path",
    label: "A path winding beneath the trees",
    eyebrow: "03 · The paths",
    title: "Paths through the estate",
    copy: [
      "Old tracks wind through the grounds, between the trees and down towards the water. They are being restored so that the whole estate can be explored on foot.",
    ],
  },
  {
    tone: "night",
    label: "Moonlight through the trees at night",
    eyebrow: "04 · After dark",
    title: "Night in the forest",
    copy: [
      "Away from the city's lights, the nights are dark and quiet, with moonlight through the branches and the sounds of the forest all around.",
    ],
  },
];

export default async function ResortEstatePage() {
  const links = await getResortLinks();
  return <>
    <section className="resort-page-hero">
      <p className="resort-eyebrow">The estate</p>
      <h1>Eighteen acres,<br /><em>left to the trees.</em></h1>
      <p className="resort-lead">Woodland, lakes and quiet paths, a short way from Bangalore.</p>
    </section>

    {chapters.map((chapter, index) => (
      <section className={`resort-section resort-chapter${index % 2 ? " resort-chapter-reverse" : ""}`} key={chapter.title}>
        <ResortPhoto tone={chapter.tone} label={chapter.label} />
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
      <a className="resort-text-link" href={links.page("/stay")}>About staying</a>
    </section>
  </>;
}
