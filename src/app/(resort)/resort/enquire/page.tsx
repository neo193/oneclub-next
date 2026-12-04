import type { Metadata } from "next";
import { ResortEnquiryForm } from "@/components/resort/resort-enquiry-form";

export const metadata: Metadata = {
  title: "Enquire now",
  description: "Send an enquiry for a stay at One Club Resort.",
};

export default function ResortEnquirePage() {
  return <>
    <section className="resort-page-hero">
      <p className="resort-eyebrow">Enquire now</p>
      <h1>Come to<br /><em>the forest.</em></h1>
      <p className="resort-lead">Tell us when you would like to stay and who is coming. We will reply personally with availability and the details of your stay.</p>
    </section>

    <section className="resort-section resort-enquire">
      <ResortEnquiryForm />
    </section>
  </>;
}
