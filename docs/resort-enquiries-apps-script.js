/**
 * The Lake Shore by One Club — enquiries web app (Google Apps Script).
 *
 * Receives enquiries from the resort website (sent by the website's server, never the browser) and
 * appends one row per enquiry to a tab of the Google Sheet it is attached to:
 *   - stay enquiries (/stay, and /enquire?type=stay)          → "Enquiries"
 *   - venue enquiries (/celebrations, and /enquire?type=venue) → "Venue enquiries"
 *   - day-out enquiries (/day-out, and /enquire?type=day)      → "Day out"
 * The tab is chosen by the enquiry's `kind`, not by the page, so a form can appear on any page.
 * Each tab is created, with its headings, on its first enquiry.
 *
 * Setup: docs/live-setup-runbook.md, section 6e. In short:
 *   1. In the Google Sheet: Extensions → Apps Script, replace the code with this file, save.
 *   2. Project Settings → Script Properties → add ENQUIRY_SECRET = <the same value as the
 *      RESORT_ENQUIRY_SHEET_SECRET worker secret>. Never put the secret in this file (the repo is public).
 *   3. Deploy → New deployment → Web app; Execute as: Me; Who has access: Anyone. Copy the /exec URL
 *      into the RESORT_ENQUIRY_SHEET_URL worker secret.
 * After changing this code: Deploy → Manage deployments → edit → Version: New version (keeps the same URL).
 */

const TABS = {
  stay: {
    name: "Enquiries",
    headers: ["Received (IST)", "Name", "Email", "Phone", "Check-in", "Check-out", "Nights", "Adults", "Children", "Message", "Status", "Notes"],
    row: (d) => [d.receivedAt, d.name, d.email, d.phone, d.checkIn, d.checkOut, d.nights, d.adults, d.children, d.message, "New", ""],
  },
  venue: {
    name: "Venue enquiries",
    headers: ["Received (IST)", "Name", "Email", "Phone", "Occasion", "Preferred date", "Alternative date", "Guests", "Message", "Status", "Notes"],
    row: (d) => [d.receivedAt, d.name, d.email, d.phone, d.occasion, d.eventDate, d.alternativeDate, d.guests, d.message, "New", ""],
  },
  // Day-out packages (2026-12-18). Replaces the older "Day visits" tab (pick-your-activities form, no longer sent);
  // that tab, if it exists, is left as it is.
  dayout: {
    name: "Day out",
    headers: ["Received (IST)", "Name", "Email", "Phone", "Visit date", "Alternative date", "Package 1", "Package 2", "Package 3", "People", "Estimate excl. GST (₹)", "Message", "Status", "Notes"],
    row: (d) => [d.receivedAt, d.name, d.email, d.phone, d.visitDate, d.alternativeDate, d.package1, d.package2, d.package3, d.people, d.estimate, d.message, "New", ""],
  },
};

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- called by Apps Script, not by this file
function doPost(e) {
  let data;
  try {
    data = JSON.parse(e.postData.contents);
  } catch {
    return respond({ ok: false, error: "bad_request" });
  }

  const expected = PropertiesService.getScriptProperties().getProperty("ENQUIRY_SECRET");
  if (!expected || data.secret !== expected) return respond({ ok: false, error: "unauthorised" });

  const tab = TABS[data.kind || "stay"];
  if (!tab) return respond({ ok: false, error: "unknown_kind" });

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    getSheet(tab).appendRow(tab.row(data).map(cell));
  } finally {
    lock.releaseLock();
  }
  return respond({ ok: true });
}

function getSheet(tab) {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = spreadsheet.getSheetByName(tab.name);
  if (!sheet) sheet = spreadsheet.insertSheet(tab.name);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(tab.headers);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, tab.headers.length).setFontWeight("bold");
  }
  return sheet;
}

/** Text that starts with = + - @ would be run as a formula: store it as plain text instead. */
function cell(value) {
  if (value === undefined || value === null) return "";
  if (typeof value === "string" && /^[=+\-@]/.test(value)) return "'" + value;
  return value;
}

function respond(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}
