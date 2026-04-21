/**
 * Test Pipeline
 * Usage: node scripts/test_pipeline.js
 *
 * Inserts a dummy client row into Google Sheets and runs the full pipeline.
 * Use this to verify the end-to-end system is working.
 */

import { spawn } from 'child_process';
import dotenv from 'dotenv';
import { appendRow, getClientRow, updateNotes } from '../utils/sheets.js';
import { log } from '../utils/logger.js';

dotenv.config();

const DUMMY_CLIENT = {
  fullName:     'John Smith',
  businessName: 'Smith Plumbing',
  trade:        'Plumber',
  town:         'Dublin',
  phone:        '087 123 4567',
  email:        'john@smithplumbing.ie',
  facebookUrl:  '',
  logoUrl:      '',
  status:       'new',
};

function runPipeline(row) {
  return new Promise((resolve, reject) => {
    log(`Running pipeline for row ${row}...`);
    const proc = spawn('node', ['scripts/run_full_pipeline.js', `--row=${row}`], {
      stdio: 'inherit',
    });
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Pipeline exited with code ${code}`));
    });
    proc.on('error', reject);
  });
}

async function run() {
  log('Test Pipeline Starting');
  log(`Dummy client: ${DUMMY_CLIENT.businessName} | ${DUMMY_CLIENT.trade} | ${DUMMY_CLIENT.town}`);

  let row;
  try {
    row = await appendRow(DUMMY_CLIENT);
    log(`Dummy client inserted at row ${row}`);
  } catch (err) {
    log(`ERROR: Could not insert dummy row: ${err.message}`);
    process.exit(1);
  }

  try {
    await runPipeline(row);
  } catch (err) {
    log(`Pipeline failed: ${err.message}`);
    process.exit(1);
  }

  // Verify results
  try {
    const result = await getClientRow(row);
    log('\n── Test Results ──────────────────────────');
    log(`Business Name: ${result.businessName}`);
    log(`Status:        ${result.status}`);
    log(`GitHub Repo:   ${result.githubRepo || '(not set)'}`);
    log(`Live URL:      ${result.liveUrl || '(not set)'}`);
    log(`Notes:         ${result.notes || '(none)'}`);
    log('─────────────────────────────────────────');

    if (result.liveUrl && result.status === 'preview_ready') {
      log('\n✓ TEST PASSED — Live URL written back to Sheets.');
    } else {
      log('\n⚠ TEST INCOMPLETE — Check the status and notes above.');
    }
  } catch (err) {
    log(`Could not verify results: ${err.message}`);
  }
}

run().catch((err) => {
  log(`Fatal error: ${err.message}`);
  process.exit(1);
});
