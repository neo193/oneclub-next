import type { Metadata } from "next";
import { ResortDayOutForm } from "@/components/resort/resort-day-out-form";
import {
  DAY_OUT_MEALS, DAY_OUT_PACKAGES, formatRupees, LARGE_GROUP_LIMIT, SALES_EMAIL, SALES_PHONE_DISPLAY, SALES_PHONE_HREF,
} from "@/lib/resort/day-out";

export const metadata: Metadata = {
  title: "Day out",
  description: "Day-out packages at The Lake Shore, a short way from Bangalore: meals from welcome drink to evening tea and a full day of activities by the lake, from ₹1,300 per person.",
};

const details = [
  ["Timings", "Zipline, ATV, kayaking, sports and the game room: 10 am to 5:30 pm. Pool from 2:30 pm, rain dance from 4 pm"],
  ["Age and height", "Some adventure activities are for ages 10 and above, with a minimum height of 120–140 cm depending on the activity"],
  ["Breakfast and dinner", "Available on request at additional cost. Let us know when you confirm your booking"],
  ["Prices", "Per person, excluding GST"],
];

export default function ResortDayOutPage() {
  return <>
    <section className="resort-page-hero">
      <p className="resort-eyebrow">Day out</p>
      <h1>A day by the lake,<br /><em>home by night.</em></h1>
      <p className="resort-lead">Three packages for a day on the estate, each with meals from a welcome drink to evening tea and a full day of things to do. Choose one for everyone, or mix them within your group.</p>
      <div className="resort-actions">
        <a className="resort-button" href="#day-out-enquiry">Enquire for your group</a>
      </div>
    </section>

    <section className="resort-section">
      <div className="resort-section-head">
        <p className="resort-eyebrow">The packages</p>
      </div>
      <div className="resort-meals">
        <p className="resort-meals-title">Every package includes</p>
        <ul>{DAY_OUT_MEALS.map((meal) => <li key={meal}>{meal}</li>)}</ul>
      </div>
      <div className="resort-package-grid">
        {DAY_OUT_PACKAGES.map((pkg) => (
          <article className="resort-package" key={pkg.id}>
            <h2>{pkg.name}</h2>
            <p className="resort-package-price"><strong>{formatRupees(pkg.pricePerPerson)}</strong><span>per person, excluding GST</span></p>
            <ul className="resort-package-list">
              {pkg.activities.map((activity) => (
                <li key={activity} className={pkg.adds.includes(activity) ? "is-added" : undefined}>{activity}</li>
              ))}
            </ul>
          </article>
        ))}
      </div>
      <p className="resort-package-key">Highlighted: what each package adds to the one before it.</p>
    </section>

    <section className="resort-section">
      <div className="resort-groups">
        <div>
          <p className="resort-eyebrow">Large groups and company outings</p>
          <h2>More than {LARGE_GROUP_LIMIT} of you?</h2>
          <p>Talk to our team directly and we will put together a day for your group, with breakfast or anything else you need.</p>
        </div>
        <div className="resort-groups-contact">
          <a href={`mailto:${SALES_EMAIL}`}>{SALES_EMAIL}</a>
          <a href={SALES_PHONE_HREF}>{SALES_PHONE_DISPLAY}</a>
        </div>
      </div>
    </section>

    <section className="resort-section">
      <div className="resort-section-head">
        <p className="resort-eyebrow">Good to know</p>
      </div>
      <dl className="resort-details resort-details-wide">
        {details.map(([term, value]) => <div key={term}><dt>{term}</dt><dd>{value}</dd></div>)}
      </dl>
    </section>

    <section className="resort-section resort-enquire" id="day-out-enquiry">
      <div className="resort-enquire-head">
        <p className="resort-eyebrow">Enquire</p>
        <h2>Plan <em>your day out.</em></h2>
        <p className="resort-lead">For groups of up to {LARGE_GROUP_LIMIT}. Choose how many of you would like each package, pick a date, and we will confirm availability and the final amount.</p>
      </div>
      <ResortDayOutForm />
      <p className="resort-form-after">Curious what the activities are like? <a className="resort-text-link" href="/activities">See the activities</a></p>
    </section>
  </>;
}
