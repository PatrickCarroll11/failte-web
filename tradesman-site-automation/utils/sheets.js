import { google } from 'googleapis';
import dotenv from 'dotenv';
dotenv.config();

const SHEET_ID = process.env.GOOGLE_SHEETS_ID;
const SERVICE_ACCOUNT_PATH = process.env.GOOGLE_SERVICE_ACCOUNT_JSON || './service-account.json';
const TAB = process.env.GOOGLE_SHEETS_TAB || 'Sheet1';

let _sheets = null;

async function getSheetsClient() {
  if (_sheets) return _sheets;
  const auth = new google.auth.GoogleAuth({
    keyFile: SERVICE_ACCOUNT_PATH,
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
  _sheets = google.sheets({ version: 'v4', auth });
  return _sheets;
}

// ── Real sheet column layout (0-indexed) ──────────────────────────────────────
// A(0)  CRM Status       B(1)  Template Status  C(2)  COMPANY
// D(3)  NAME             E(4)  NUMBER           F(5)  EMAIL
// G(6)  Notes            H(7)  LOCATION         I(8)  PRICE/month
// J(9)  Set Up Fee       K(10) Socials          L(11) Logo
// M(12) DATE             N(13) Template 1       O(14) Template 2
// ── Automation output columns (written by pipeline) ───────────────────────────
// P(15) Auto Status      Q(16) GitHub Repo      R(17) Live URL
// S(18) Auto Notes       T(19) Research JSON

export async function getClientRow(rowNumber) {
  const sheets = await getSheetsClient();
  const range = `${TAB}!A${rowNumber}:T${rowNumber}`;
  const res = await sheets.spreadsheets.values.get({ spreadsheetId: SHEET_ID, range });
  const row = res.data.values?.[0];
  if (!row) throw new Error(`No data found in row ${rowNumber}`);

  return {
    businessName: row[2]  || '',   // C = COMPANY
    fullName:     row[3]  || '',   // D = NAME
    phone:        row[4]  || '',   // E = NUMBER
    email:        row[5]  || '',   // F = EMAIL
    town:         row[7]  || '',   // H = LOCATION
    facebookUrl:  row[10] || '',   // K = Socials
    logoUrl:      row[11] || '',   // L = Logo
    // trade: not in sheet — research agent infers it from business name
    trade:        '',
    // Automation output columns
    status:       row[15] || '',   // P = Auto Status
    githubRepo:   row[16] || '',   // Q = GitHub Repo
    liveUrl:      row[17] || '',   // R = Live URL
    notes:        row[18] || '',   // S = Auto Notes
    researchJson: row[19] || '',   // T = Research JSON
  };
}

export async function updateCell(rowNumber, column, value) {
  const sheets = await getSheetsClient();
  const colLetter = columnToLetter(column);
  const range = `${TAB}!${colLetter}${rowNumber}`;
  await sheets.spreadsheets.values.update({
    spreadsheetId: SHEET_ID,
    range,
    valueInputOption: 'RAW',
    requestBody: { values: [[value]] },
  });
}

export async function updateStatus(rowNumber, status) {
  await updateCell(rowNumber, 16, status); // column P
}

export async function updateResearchJson(rowNumber, json) {
  await updateCell(rowNumber, 20, JSON.stringify(json)); // column T
}

export async function updateGithubRepo(rowNumber, repoUrl) {
  await updateCell(rowNumber, 17, repoUrl); // column Q
}

export async function updateLiveUrl(rowNumber, liveUrl) {
  await updateCell(rowNumber, 18, liveUrl); // column R
}

export async function updateNotes(rowNumber, notes) {
  await updateCell(rowNumber, 19, notes); // column S
}

export async function appendRow(data) {
  const sheets = await getSheetsClient();
  // Appends to the data columns (C onwards), leaving A-B (CRM columns) blank
  const range = `${TAB}!C:T`;
  const values = [
    data.businessName || '',  // C
    data.fullName     || '',  // D
    data.phone        || '',  // E
    data.email        || '',  // F
    '',                       // G (Notes — leave blank)
    data.town         || '',  // H
    '',                       // I (PRICE/month)
    '',                       // J (Set Up Fee)
    data.facebookUrl  || '',  // K
    data.logoUrl      || '',  // L
    '',                       // M (DATE)
    '',                       // N (Template 1)
    '',                       // O (Template 2)
    data.status || 'new',     // P (Auto Status)
  ];
  const res = await sheets.spreadsheets.values.append({
    spreadsheetId: SHEET_ID,
    range,
    valueInputOption: 'RAW',
    insertDataOption: 'INSERT_ROWS',
    requestBody: { values: [values] },
  });
  const updatedRange = res.data.updates.updatedRange;
  const rowNum = parseInt(updatedRange.split('!')[1].split(':')[0].replace(/\D/g, ''));
  return rowNum;
}

function columnToLetter(col) {
  let letter = '';
  while (col > 0) {
    const mod = (col - 1) % 26;
    letter = String.fromCharCode(65 + mod) + letter;
    col = Math.floor((col - 1) / 26);
  }
  return letter;
}
