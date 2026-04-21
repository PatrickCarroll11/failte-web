import { updateNotes } from './sheets.js';

let _rowNumber = null;

export function setRow(row) {
  _rowNumber = row;
}

export function log(message) {
  const ts = new Date().toISOString().replace('T', ' ').slice(0, 19);
  console.log(`[${ts}] ${message}`);
}

export function logStep(step, message) {
  log(`[${step}] ${message}`);
}

export async function logError(step, error, rowNumber = _rowNumber) {
  const msg = error?.message || String(error);
  console.error(`[ERROR][${step}] ${msg}`);
  if (rowNumber) {
    try {
      await updateNotes(rowNumber, `ERROR in ${step}: ${msg}`);
    } catch {}
  }
}

export function startTimer(label) {
  const start = Date.now();
  return {
    end: () => {
      const elapsed = ((Date.now() - start) / 1000).toFixed(1);
      log(`${label} completed in ${elapsed}s`);
      return elapsed;
    },
  };
}
