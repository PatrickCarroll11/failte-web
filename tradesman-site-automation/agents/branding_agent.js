/**
 * Branding Agent — Session 3B
 * Usage: node agents/branding_agent.js --row=2
 *
 * If the client has a logo URL:
 *   1. Downloads the logo
 *   2. Calls Claude to extract brand colours
 *   3. Removes background via remove.bg
 *   4. Uploads logo.png to the GitHub repo
 *   5. Updates src/index.css with extracted colours
 *   6. Triggers GitHub Actions redeploy
 *   7. Updates status to preview_ready
 *
 * If no logo URL: skips cleanly.
 */

import Anthropic from '@anthropic-ai/sdk';
import axios from 'axios';
import FormData from 'form-data';
import dotenv from 'dotenv';
import { getClientRow, updateStatus, updateNotes } from '../utils/sheets.js';
import { getFile, uploadFile, pollDeployment } from '../utils/github.js';
import { log, logError, startTimer, setRow } from '../utils/logger.js';

dotenv.config();

const claude = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const REMOVEBG_KEY = process.env.REMOVEBG_API_KEY;

const ROW = parseInt(process.argv.find((a) => a.startsWith('--row='))?.split('=')[1] || '0');
if (!ROW) { console.error('Usage: node agents/branding_agent.js --row=2'); process.exit(1); }

setRow(ROW);

// ─── Helpers ──────────────────────────────────────────────────────────────────

function hexToHsl(hex) {
  const r=parseInt(hex.slice(1,3),16)/255, g=parseInt(hex.slice(3,5),16)/255, b=parseInt(hex.slice(5,7),16)/255;
  const max=Math.max(r,g,b),min=Math.min(r,g,b); let h=0,s=0; const l=(max+min)/2;
  if(max!==min){const d=max-min;s=l>0.5?d/(2-max-min):d/(max+min);
    switch(max){case r:h=((g-b)/d+(g<b?6:0))/6;break;case g:h=((b-r)/d+2)/6;break;case b:h=((r-g)/d+4)/6;}}
  return `${Math.round(h*360)} ${Math.round(s*100)}% ${Math.round(l*100)}%`;
}

function hslParts(hex) {
  const hsl = hexToHsl(hex);
  const parts = hsl.split(' ');
  return { h: parts[0], s: parseInt(parts[1]), l: parseInt(parts[2]), hsl };
}

async function downloadLogo(url) {
  log(`Downloading logo: ${url}`);

  // Google Drive: convert share/view URLs to direct download and bypass virus-scan confirmation
  if (url.includes('drive.google.com')) {
    const idMatch = url.match(/[?&]id=([^&]+)/) || url.match(/\/d\/([^/]+)/);
    if (idMatch) {
      const fileId = idMatch[1];
      // Use the export=download&confirm=t trick to skip the "large file" warning page
      url = `https://drive.google.com/uc?export=download&confirm=t&id=${fileId}`;
    }
  }

  const res = await axios.get(url, {
    responseType: 'arraybuffer',
    maxRedirects: 5,
    headers: { 'User-Agent': 'Mozilla/5.0' },
  });

  const buf = Buffer.from(res.data);

  // Guard: if Google Drive returned an HTML confirmation page instead of the image, throw clearly
  if (buf.slice(0, 5).toString() === '<!DOC' || buf.slice(0, 6).toString() === '<html>') {
    throw new Error('Google Drive returned an HTML page instead of the image. Make sure the file is shared as "Anyone with link".');
  }

  return buf;
}

async function extractColours(logoBuffer) {
  log('Extracting colours via Claude vision...');
  const base64 = logoBuffer.toString('base64');
  // Detect MIME type from magic bytes
  const sig = logoBuffer.slice(0, 4).toString('hex');
  const mimeType = sig.startsWith('ffd8') ? 'image/jpeg'
    : sig.startsWith('89504e47') ? 'image/png'
    : sig.startsWith('47494638') ? 'image/gif'
    : sig.startsWith('52494646') ? 'image/webp'
    : 'image/jpeg'; // fallback

  const msg = await claude.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 512,
    messages: [{
      role: 'user',
      content: [
        {
          type: 'image',
          source: { type: 'base64', media_type: mimeType, data: base64 },
        },
        {
          type: 'text',
          text: `Analyse this logo and extract a PROFESSIONAL BRAND COLOUR SYSTEM.

Return ONLY JSON:
{
  "primaryHex": "#hex",
  "accentHex": "#hex",
  "backgroundHex": "#hex",
  "textOnPrimary": "#ffffff or #000000",
  "isDark": true/false
}

RULES:
* primaryHex = main brand colour (often black, navy, dark tone)
* accentHex = most visually striking colour (RED, ORANGE, BLUE etc)
* backgroundHex = light neutral (white or light grey)

CRITICAL:
* If a strong colour (like red) exists → MUST be accentHex
* NEVER return only black/white/grey
* Ignore subtle shades, shadows, gradients
* Focus on bold brand identity colours

Example:
Black + Red logo →
primaryHex: #000000
accentHex: #ff0000
backgroundHex: #ffffff

Return ONLY JSON.`,
        },
      ],
    }],
  });

  // Strip markdown fences if Claude wrapped the JSON
  const raw = msg.content[0].text.replace(/^```[a-z]*\n?/i, '').replace(/\n?```$/i, '').trim();
  return JSON.parse(raw);
}

async function removeBackground(logoBuffer) {
  if (!REMOVEBG_KEY) {
    log('No REMOVEBG_API_KEY set — skipping background removal.');
    return logoBuffer;
  }
  log('Removing logo background via remove.bg...');
  const form = new FormData();
  form.append('image_file', logoBuffer, { filename: 'logo.png', contentType: 'image/png' });
  form.append('size', 'auto');

  try {
    const res = await axios.post('https://api.remove.bg/v1.0/removebg', form, {
      headers: { ...form.getHeaders(), 'X-Api-Key': REMOVEBG_KEY },
      responseType: 'arraybuffer',
    });
    log('Background removed successfully.');
    return Buffer.from(res.data);
  } catch (err) {
    log(`remove.bg failed (${err.response?.status || err.message}) — using original logo.`);
    return logoBuffer;
  }
}

async function updateIndexCss(repoName, colours) {
  log('Updating src/index.css with brand colours...');

  const { primaryHex, accentHex, backgroundHex, textOnPrimary } = colours;

  const primary = hslParts(primaryHex);
  const accent = hslParts(accentHex || primaryHex);
  const background = hslParts(backgroundHex || '#f9fafb');

  // Keep legacy aliases used below
  const { h, s, l, hsl: primaryHsl } = primary;
  const foreground = textOnPrimary === '#ffffff' ? '0 0% 100%' : '0 0% 10%';

  let css;
  try {
    css = await getFile(repoName, 'src/index.css');
  } catch (err) {
    throw new Error(`Could not read src/index.css from repo: ${err.message}`);
  }

  // Replace all colour variables
  const replacements = [
    [/--primary: [^;]+;/, `--primary: ${primary.hsl};`],
    [/--primary-foreground: [^;]+;/, `--primary-foreground: ${textOnPrimary === '#ffffff' ? '0 0% 100%' : '0 0% 10%'};`],

    [/--accent: [^;]+;/, `--accent: ${accent.hsl};`],
    [/--accent-foreground: [^;]+;/, `--accent-foreground: ${accent.l < 50 ? '0 0% 100%' : '0 0% 10%'};`],

    [/--background: [^;]+;/, `--background: ${background.hsl};`],

    [/--secondary: [^;]+;/, `--secondary: ${background.hsl};`],
    [/--section-alt: [^;]+;/, `--section-alt: ${background.hsl};`],

    [/--ring: [^;]+;/, `--ring: ${accent.hsl};`],
    [/--border: [^;]+;/, `--border: ${primary.h} ${Math.round(primary.s * 0.1)}% 85%;`],
    [/--input: [^;]+;/, `--input: ${primary.h} ${Math.round(primary.s * 0.1)}% 85%;`],

    [/--brand-green: [^;]+;/, `--brand-green: ${primary.hsl};`],
    [/--brand-green-light: [^;]+;/, `--brand-green-light: ${accent.h} ${Math.round(accent.s * 0.3)}% 93%;`],
    [/--sidebar-primary: [^;]+;/, `--sidebar-primary: ${primary.hsl};`],
    [/--sidebar-primary-foreground: [^;]+;/, `--sidebar-primary-foreground: ${foreground};`],
    [/--sidebar-ring: [^;]+;/, `--sidebar-ring: ${accent.hsl};`],

    [/.hero-gradient \{[\s\S]*?\}/, `.hero-gradient {\n    background: linear-gradient(\n      to bottom,\n      hsla(${primary.h}, ${primary.s}%, ${Math.min(primary.l, 30)}%, 0.8),\n      hsla(${primary.h}, ${primary.s}%, 10%, 0.95)\n    );\n  }`],
  ];

  let missedCount = 0;
  for (const [pattern, replacement] of replacements) {
    if (!pattern.test(css)) {
      log(`WARN: CSS replacement pattern not matched: ${pattern}`);
      missedCount++;
    }
    css = css.replace(pattern, replacement);
  }
  if (missedCount > 0) {
    log(`WARN: ${missedCount} CSS variable(s) were not found/replaced — colours may not update.`);
  } else {
    log('All CSS colour variables replaced successfully.');
  }

  await uploadFile(repoName, 'src/index.css', css, 'feat: apply brand colours from logo');
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function run() {
  const timer = startTimer('Branding Agent');
  log(`Branding agent for row ${ROW}`);

  const client = await getClientRow(ROW);

  if (!client.logoUrl) {
    log('No logo URL in column L — skipping branding agent.');
    return;
  }

  let research;
  try {
    research = JSON.parse(client.researchJson);
  } catch {
    throw new Error('Research JSON missing — run research_agent first.');
  }

  const repoName = `${research.clientSlug}-website`;
  log(`Logo URL: ${client.logoUrl}`);
  log(`Repo: ${repoName}`);

  // Step A — Download logo
  let logoBuffer;
  try {
    logoBuffer = await downloadLogo(client.logoUrl);
  } catch (err) {
    await logError('download-logo', err);
    await updateNotes(ROW, `Branding: could not download logo — ${err.message}`);
    return;
  }

  // Step B — Extract colours
  let colours;
  try {
    colours = await extractColours(logoBuffer);
    log(`Primary: ${colours.primaryHex} | Accent: ${colours.accentHex} | Background: ${colours.backgroundHex} | Text on primary: ${colours.textOnPrimary}`);
  } catch (err) {
    await logError('extract-colours', err);
    await updateNotes(ROW, `Branding: colour extraction failed — ${err.message}`);
    return;
  }

  // Step C — Remove background
  let cleanLogo;
  try {
    cleanLogo = await removeBackground(logoBuffer);
  } catch (err) {
    log(`Background removal failed: ${err.message} — using original`);
    cleanLogo = logoBuffer;
  }

  // Step D — Upload logo to repo
  log('Uploading logo.png to GitHub repo...');
  await uploadFile(repoName, 'src/assets/logo.png', cleanLogo, 'feat: add client logo');

  // Step E — Update CSS colours
  try {
    await updateIndexCss(repoName, colours);
  } catch (err) {
    await logError('update-css', err);
    await updateNotes(ROW, `Branding: CSS update failed — ${err.message}`);
    return;
  }

  // Step F — Wait for GitHub Actions to finish deploying the branding commit
  log('Waiting for GitHub Actions to deploy branding changes...');
  const liveUrl = await pollDeployment(repoName);
  log(`Deployed: ${liveUrl}`);

  // Step G — Update status
  await updateStatus(ROW, 'preview_ready');

  timer.end();
  log('Branding complete. Site is live with client logo and colours.');
  log('Status set to preview_ready.');
}

run().catch(async (err) => {
  await logError('branding-agent', err);
  process.exit(1);
});
