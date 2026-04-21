/**
 * Sheets Watcher
 * Usage: node watch_sheets.js
 *
 * Polls Google Sheets every 60 seconds. When it finds a row where
 * column I (Status) = 'new', it immediately triggers the full pipeline
 * for that row, then marks it 'building' so it won't trigger again.
 *
 * Run this once and leave it running. One pipeline at a time per row —
 * duplicate triggers for the same row are ignored.
 */

import { spawn } from 'child_process';
import { google } from 'googleapis';
import dotenv from 'dotenv';
import { log } from './utils/logger.js';

dotenv.config();

const SHEET_ID = process.env.GOOGLE_SHEETS_ID;
const SERVICE_ACCOUNT_PATH = process.env.GOOGLE_SERVICE_ACCOUNT_JSON || './service-account.json';
const POLL_INTERVAL_MS = 60_000;
const TAB = process.env.GOOGLE_SHEETS_TAB || 'Sheet1';

// Rows currently being processed — prevents duplicate runs
const activeRows = new Set();

let sheetsClient = null;

async function getSheetsClient() {
  if (sheetsClient) return sheetsClient;
  const auth = new google.auth.GoogleAuth({
    keyFile: SERVICE_ACCOUNT_PATH,
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
  sheetsClient = google.sheets({ version: 'v4', auth });
  return sheetsClient;
}

async function getNewRows() {
  const sheets = await getSheetsClient();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SHEET_ID,
    range: `${TAB}!A:P`,
  });

  const rows = res.data.values || [];
  const newRows = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const rowNumber = i + 1;
    const status = (row[15] || '').trim().toLowerCase(); // column P (index 15) = Auto Status
    const businessName = row[2] || ''; // column C = COMPANY

    if (status === 'new' && businessName) {
      newRows.push({ rowNumber, businessName });
    }
  }

  return newRows;
}

async function markBuilding(rowNumber) {
  const sheets = await getSheetsClient();
  await sheets.spreadsheets.values.update({
    spreadsheetId: SHEET_ID,
    range: `${TAB}!I${rowNumber}`,
    valueInputOption: 'RAW',
    requestBody: { values: [['building']] },
  });
}

function runPipeline(rowNumber, businessName) {
  log(`Starting pipeline for row ${rowNumber} — ${businessName}`);
  activeRows.add(rowNumber);

  const proc = spawn('node', ['scripts/run_full_pipeline.js', `--row=${rowNumber}`], {
    stdio: 'inherit',
  });

  proc.on('close', (code) => {
    activeRows.delete(rowNumber);
    log(`Pipeline for row ${rowNumber} (${businessName}) finished — exit code ${code}`);
  });

  proc.on('error', (err) => {
    activeRows.delete(rowNumber);
    log(`Pipeline for row ${rowNumber} (${businessName}) error: ${err.message}`);
  });
}

async function poll() {
  try {
    const newRows = await getNewRows();

    if (newRows.length === 0) return;

    for (const { rowNumber, businessName } of newRows) {
      if (activeRows.has(rowNumber)) {
        log(`Row ${rowNumber} already running — skipping`);
        continue;
      }

      // Mark as building immediately to prevent a second poll from picking it up
      await markBuilding(rowNumber);
      runPipeline(rowNumber, businessName);
    }
  } catch (err) {
    log(`Poll error: ${err.message}`);
  }
}

async function start() {
  log('Sheets watcher started');
  log(`Polling every ${POLL_INTERVAL_MS / 1000}s for rows with Status = "new"`);
  log('Press Ctrl+C to stop\n');

  // Run immediately on start, then on interval
  await poll();
  setInterval(poll, POLL_INTERVAL_MS);
}

start();
