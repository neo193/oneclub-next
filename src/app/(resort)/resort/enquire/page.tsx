import type { Metadata } from "next";
import { ResortEnquiryChooser } from "@/components/resort/resort-enquiry-chooser";
import { parseEnquiryType } from "@/lib/resort/enquiry-types";

export const metadata: Metadata = {
  title: "Enquire now",
  description: "Send an enquiry to The Lake Shore: a stay, a celebration by the lake or a day visit.",
};

export default async function ResortEnquirePage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const { type } = await searchParams;
  return <>
    <section className="resort-page-hero">
      <p className="resort-eyebrow">Enquire now</p>
      <h1>Come and<br /><em>unwind.</em></h1>
      <p className="resort-lead">Whether it is a stay, a celebration by the lake or a day out, tell us what you have in mind. We will reply personally with availability and everything you need.</p>
    </section>

    <section className="resort-section resort-enquire">
      <ResortEnquiryChooser initialType={parseEnquiryType(type)} />
    </section>
  </>;
}
