import Image from "next/image";

export type ResortPhotoTone = "canopy" | "lake" | "pool" | "lawn" | "villa" | "path" | "night";

type ResortPhotoProps = {
  /** What the photograph shows; used as alt text and, until a photo exists, as the placeholder caption. */
  label: string;
  tone: ResortPhotoTone;
  /** Path under /public once the photograph has been shot, e.g. "/assets/resort/canopy.jpg". */
  src?: string;
  className?: string;
  priority?: boolean;
};

/** A photograph of the estate, or a toned placeholder until the photo is available. */
export function ResortPhoto({ label, tone, src, className, priority }: ResortPhotoProps) {
  const classes = ["resort-photo", `resort-photo-${tone}`, className].filter(Boolean).join(" ");
  if (src) {
    return <div className={classes}><Image src={src} alt={label} fill sizes="(max-width: 900px) 100vw, 50vw" priority={priority} /></div>;
  }
  return <div className={classes} role="img" aria-label={label}><span className="resort-photo-note">Photograph to come · {label}</span></div>;
}
