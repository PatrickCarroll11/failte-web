/**
 * Full Pipeline Orchestrator — Session 4
 * Usage: node scripts/run_full_pipeline.js --row=2
 *
 * Runs all agents in sequence. Skips optional agents cleanly
 * if Facebook/logo data is missing. Logs every step with timing.
 */

import { spawn } from 'child_process';
import dotenv from 'dotenv';
import { getClientRow, updateStatus, updateNotes } from '../utils/sheets.js';
import { log, logError } from '../utils/logger.js';

dotenv.config();

const ROW = parseInt(process.argv.find((a) => a.startsWith('--row='))?.split('=')[1] || '0');
if (!ROW) { console.error('Usage: node scripts/run_full_pipeline.js --row=2'); process.exit(1); }

const pipeline = [
  { name: '1. Business Research',   agent: 'agents/research_agent.js',    required: true  },
  { name: '2. Site Build + Deploy', agent: 'agents/site_builder_agent.js', required: true  },
  { name: '3. Photo Injection',     agent: 'agents/photo_agent.js',        required: false },
  { name: '4. Logo + Branding',     agent: 'agents/branding_agent.js',     required: false },
];

function runAgent(agentPath, row) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const proc = spawn('node', [agentPath, `--row=${row}`], { stdio: 'inherit' });
    proc.on('close', (code) => {
      const elapsed = ((Date.now() - start) / 1000).toFixed(1);
      if (code === 0) {
        resolve({ success: true, elapsed });
      } else {
        reject(new Error(`Agent exited with code ${code} after ${elapsed}s`));
      }
    });
    proc.on('error', reject);
  });
}

async function run() {
  const pipelineStart = Date.now();
  log(`\n${'═'.repeat(60)}`);
  log(`PIPELINE START — Row ${ROW}`);
  log(`${'═'.repeat(60)}\n`);

  let client;
  try {
    client = await getClientRow(ROW);
  } catch (err) {
    log(`ERROR: Could not read row ${ROW}: ${err.message}`);
    process.exit(1);
  }

  log(`Client: ${client.businessName} | ${client.trade} | ${client.town}`);
  log(`Facebook: ${client.facebookUrl || 'none'}`);
  log(`Logo: ${client.logoUrl || 'none'}\n`);

  const results = [];

  for (const step of pipeline) {
    log(`\n${'─'.repeat(60)}`);
    log(`STEP: ${step.name}`);
    log(`${'─'.repeat(60)}`);

    const start = Date.now();

    try {
      const result = await runAgent(step.agent, ROW);
      const elapsed = ((Date.now() - start) / 1000).toFixed(1);
      log(`✓ ${step.name} — DONE in ${elapsed}s`);
      results.push({ step: step.name, status: 'success', elapsed });
    } catch (err) {
      const elapsed = ((Date.now() - start) / 1000).toFixed(1);
      log(`✗ ${step.name} — FAILED after ${elapsed}s: ${err.message}`);
      results.push({ step: step.name, status: 'failed', elapsed, error: err.message });

      if (step.required) {
        await updateStatus(ROW, 'error');
        await updateNotes(ROW, `Pipeline failed at ${step.name}: ${err.message}`);
        log('\nPipeline aborted — required step failed.');
        break;
      } else {
        log('Optional step failed — continuing pipeline.');
      }
    }
  }

  const totalElapsed = ((Date.now() - pipelineStart) / 1000).toFixed(1);

  log(`\n${'═'.repeat(60)}`);
  log(`PIPELINE SUMMARY — ${totalElapsed}s total`);
  log(`${'═'.repeat(60)}`);

  for (const r of results) {
    const icon = r.status === 'success' ? '✓' : '✗';
    log(`${icon} ${r.step} (${r.elapsed}s)${r.error ? ` — ${r.error}` : ''}`);
  }

  const failed = results.filter((r) => r.status === 'failed');
  if (failed.length === 0) {
    log('\nAll steps completed successfully.');
  } else {
    log(`\n${failed.length} step(s) failed.`);
  }

  log(`${'═'.repeat(60)}\n`);
}

run().catch(async (err) => {
  await logError('pipeline', err);
  process.exit(1);
});
