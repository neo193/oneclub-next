import type { Metadata } from "next";
import { MEMBER_STAY_REQUEST_PATH, mainSite } from "@/lib/resort/site";

export const metadata: Metadata = {
  title: "Plan a stay",
  description: "How to plan a stay at One Club Resort.",
};

export default function ResortEnquirePage() {
  return <>
    <section className="resort-page-hero">
      <p className="resort-eyebrow">Plan a stay</p>
      <h1>Come to<br /><em>the forest.</em></h1>
      <p className="resort-lead">One Club Resort is part of One Club, a private membership club. Here is how to plan your visit.</p>
    </section>

    <section className="resort-section">
      <div className="resort-paths">
        <article className="resort-path">
          <p className="resort-eyebrow">One Club members</p>
          <h2>Request a stay</h2>
          <p>Sign in to your member portal and send your dates to our concierge. We will confirm the details with you.</p>
          <a className="resort-button" href={mainSite(MEMBER_STAY_REQUEST_PATH)}>Go to the member portal</a>
        </article>
        <article className="resort-path resort-path-gold">
          <p className="resort-eyebrow resort-eyebrow-gold">Not yet a member</p>
          <h2>Discover One Club</h2>
          <p>Membership is offered by invitation. Tell us a little about yourself and the One Club team will be in touch.</p>
          <a className="resort-button resort-button-gold" href={mainSite("/contact")}>Send an enquiry</a>
        </article>
      </div>
    </section>
  </>;
}
