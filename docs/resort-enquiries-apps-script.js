/**
 * One Club Resort — enquiries web app (Google Apps Script).
 *
 * Receives enquiries from resort.oneclub.net.in/enquire (sent by the website's server, never the
 * browser) and appends one row per enquiry to the "Enquiries" tab of the Google Sheet it is attached to.
 *
 * Setup: docs/live-setup-runbook.md, section 6e. In short:
 *   1. In the Google Sheet: Extensions → Apps Script, replace the code with this file, save.
 *   2. Project Settings → Script Properties → add ENQUIRY_SECRET = <the same value as the
 *      RESORT_ENQUIRY_SHEET_SECRET worker secret>. Never put the secret in this file (the repo is public).
 *   3. Deploy → New deployment → Web app; Execute as: Me; Who has access: Anyone. Copy the /exec URL
 *      into the RESORT_ENQUIRY_SHEET_URL worker secret.
 * After changing this code: Deploy → Manage deployments → edit → Version: New version (keeps the same URL).
 */

const SHEET_NAME = "Enquiries";
const HEADERS = ["Received (IST)", "Name", "Email", "Phone", "Check-in", "Check-out", "Nights", "Adults", "Children", "Message", "Status", "Notes"];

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

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    getSheet().appendRow([
      data.receivedAt, data.name, data.email, data.phone, data.checkIn, data.checkOut,
      data.nights, data.adults, data.children, data.message, "New", "",
    ].map(cell));
  } finally {
    lock.releaseLock();
  }
  return respond({ ok: true });
}

function getSheet() {
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = spreadsheet.getSheetByName(SHEET_NAME);
  if (!sheet) sheet = spreadsheet.insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight("bold");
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
