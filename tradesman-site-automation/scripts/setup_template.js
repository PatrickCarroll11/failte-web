/**
 * One-time setup: clone the template repository
 * Usage: node scripts/setup_template.js
 *
 * Clones https://github.com/PatrickCarroll11/peadarholohan into ../_template/
 * Only needs to be run once.
 */

import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { log } from '../utils/logger.js';

const TEMPLATE_REPO = 'https://github.com/PatrickCarroll11/peadarholohan';
const TEMPLATE_DIR = path.resolve('../_template');

async function run() {
  log('Template Setup');

  if (fs.existsSync(TEMPLATE_DIR)) {
    log(`Template already exists at ${TEMPLATE_DIR}`);
    log('Pulling latest changes...');
    try {
      execSync('git pull', { cwd: TEMPLATE_DIR, stdio: 'inherit' });
      log('Template updated.');
    } catch {
      log('Could not pull — using existing template.');
    }
    return;
  }

  log(`Cloning ${TEMPLATE_REPO}...`);
  execSync(`git clone ${TEMPLATE_REPO} ${TEMPLATE_DIR}`, { stdio: 'inherit' });
  log(`Template cloned to ${TEMPLATE_DIR}`);

  // Verify key files exist
  const checks = [
    '_template/src/index.css',
    '_template/src/components/Header.tsx',
    '_template/src/components/HeroSection.tsx',
    '_template/src/components/ServicesGrid.tsx',
    '_template/src/components/Footer.tsx',
    '_template/src/data/projects.ts',
    '_template/tailwind.config.ts',
    '_template/vite.config.ts',
  ];

  let allGood = true;
  for (const check of checks) {
    const fullPath = path.resolve('..', check);
    if (fs.existsSync(fullPath)) {
      log(`  ✓ ${check}`);
    } else {
      log(`  ✗ MISSING: ${check}`);
      allGood = false;
    }
  }

  if (allGood) {
    log('\nTemplate is ready. You can now run the pipeline.');
  } else {
    log('\nSome expected files are missing. Check the template repo.');
  }
}

run().catch((err) => {
  log(`Setup failed: ${err.message}`);
  process.exit(1);
});
