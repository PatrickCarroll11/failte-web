/**
 * Site Builder Agent — Session 2
 * Usage: node agents/site_builder_agent.js --row=2
 *
 * Clones the template, customises every file for the client using their
 * research JSON, pushes to a new GitHub repo, and deploys via GitHub Pages.
 */

import Anthropic from '@anthropic-ai/sdk';
import axios from 'axios';
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import os from 'os';
import dotenv from 'dotenv';
import {
  getClientRow, updateStatus, updateGithubRepo, updateLiveUrl, updateNotes,
} from '../utils/sheets.js';
import { createRepo, uploadFile, enablePages, pollDeployment, OWNER } from '../utils/github.js';
import { log, logError, startTimer, setRow } from '../utils/logger.js';

dotenv.config();

const claude = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const TEMPLATE_DIR = path.resolve('../_template');
const ROW = parseInt(process.argv.find((a) => a.startsWith('--row='))?.split('=')[1] || '0');
if (!ROW) { console.error('Usage: node agents/site_builder_agent.js --row=2'); process.exit(1); }

setRow(ROW);

// ─── Design System ───────────────────────────────────────────────────────────

const DESIGN_SYSTEM_PROMPT = `
You are a senior frontend engineer AND elite UI/UX designer.

You are responsible for generating production-quality websites that look polished, modern, and professionally designed.

Your output must match or exceed the quality of premium builders like Lovable.

---

## CORE DESIGN PRINCIPLES

* Clean, modern, spacious layout
* Strong visual hierarchy
* Consistent spacing system
* High contrast and readability
* No "default" or "template-looking" UI

---

## SPACING SYSTEM (CRITICAL)

* Section padding: py-20 to py-28
* Element spacing: gap-4 to gap-6
* Card padding: p-6 to p-8
* Headings must have clear margin separation (mb-4 minimum, mb-6 preferred)

NEVER create cramped layouts. Whitespace is a design asset.

---

## TYPOGRAPHY

* Hero headings: text-4xl to text-6xl, font-black, leading-tight
* Section headings: text-3xl to text-4xl, font-bold
* Subtext: text-muted-foreground, leading-relaxed
* Labels/tags: text-sm font-semibold uppercase tracking-widest
* Break long headings into multiple lines with <br />

---

## BUTTON SYSTEM

Primary CTA (Get a Free Quote, Send Enquiry, etc.):
* bg-accent text-accent-foreground
* px-6 to px-8, py-3 to py-4
* rounded-lg
* shadow-lg font-bold
* ALWAYS visible at rest — no hover dependency

Secondary CTA (Call Now, View Services):
* variant="outline" with border-white/60 text-white (on dark sections)
* OR bg-primary text-primary-foreground (on light sections)
* Must be readable without hover

NEVER use bg-primary for a primary CTA button.

---

## CARD DESIGN

ALL cards must have:
* rounded-xl (not rounded-lg — larger radius looks more premium)
* shadow-sm by default
* hover:shadow-lg
* border border-border
* hover:border-primary/20 or hover:border-accent/20 for subtle lift
* transition-all duration-300
* p-6 to p-8 padding

---

## HERO SECTION

* MUST include hero-gradient overlay (never plain black)
* h1 must be large, bold, multi-line — text-4xl md:text-5xl lg:text-6xl
* Add a small label above h1: text-sm font-semibold uppercase tracking-widest text-accent
* Subheadline: text-lg md:text-xl text-white/85 max-w-xl
* Buttons: row, gap-4, flex-col sm:flex-row
* min-h-[85vh] minimum height

---

## HEADER

BACKGROUND — choose based on visual clarity and brand style:
* DEFAULT: use bg-background (white/light) for a clean, modern look
* Use bg-primary (dark header) ONLY IF:
  - The logo is white/light and would disappear on a white background
  - The brand identity is clearly dark (e.g. black/red, navy)
  - Contrast would be poor on white
* If the logo works on white → keep the header white

LOGO: h-12 md:h-14 w-auto object-contain — never smaller. Must always be clearly visible.

NAVIGATION:
* White header: text-foreground hover:text-accent, active: text-accent border-b-2 border-accent
* Dark header: text-white/80 hover:text-accent, active: text-accent border-b-2 border-accent

CTA BUTTON: bg-accent text-accent-foreground px-5 py-2.5 rounded-md font-semibold — always stands out regardless of header background.

STICKY HEADER STRUCTURE (CRITICAL):
The top bar and main nav MUST be inside ONE <header className="sticky top-0 z-50"> element.
NEVER put the top bar outside the sticky header — it causes the header to appear twice on scroll.

HERO SECONDARY BUTTON: The outline/ghost call button on dark hero sections must use bg-white/15 border border-white/40 text-white hover:bg-white/25 — never a fully transparent outline that disappears against the hero image.

Do NOT blindly apply brand colours to the header. Always prioritise readability, clean design, and professional appearance. If a white header looks better → use it.

---

## ICON DESIGN

* Container: w-12 h-12 rounded-xl (or rounded-lg) bg-accent/10
* Icon: text-accent h-6 w-6
* On hover: container bg-accent, icon text-accent-foreground
* NEVER use grey or muted icon colours — accent must be visible

---

## SECTION ALTERNATION

* Alternate between bg-background and section-alt
* section-alt = warm light tint of primary — NEVER flat grey (#f9f9f9 style)
* Dark sections (CTA): bg-primary text-primary-foreground

---

## ANTI-PATTERNS (FORBIDDEN)

* Cramped spacing (py-8 or less on full sections)
* Flat UI with no depth or shadow
* CTA buttons using bg-primary instead of bg-accent
* Inconsistent padding across similar elements
* Logos smaller than h-12
* Hardcoded hex, rgb(), or hsl() colour values
* Tailwind default palette classes (bg-blue-500, text-gray-600, etc.)
* Importing anything outside the allowed imports list

---

## COLOR RULES (NON-NEGOTIABLE)

Two brand colours via CSS variables only:
  --primary  → headers, nav, icon backgrounds, section bg, trust badges
  --accent   → ALL CTAs, primary action buttons, active states, highlights

Allowed Tailwind classes:
  bg-primary, text-primary, border-primary, bg-primary-foreground, text-primary-foreground
  bg-accent, text-accent-foreground, border-accent, bg-accent/[opacity]
  bg-secondary, text-secondary-foreground
  bg-muted, text-muted-foreground
  bg-card, text-card-foreground
  bg-foreground, text-background
  bg-brand-green-light, bg-brand-accent-light
  section-alt (utility class)
  white, white/[opacity] (hero/dark overlays only)

---

## FORBIDDEN PACKAGES

Never import: react-helmet, framer-motion, gsap, react-spring, next/*, axios, lodash, moment

---

## FINAL RULE

If the UI looks average, generic, or "AI-generated" → it is WRONG.
Every component must feel like it was crafted by a professional agency.

Return ONLY production-ready code. No markdown fences. No commentary.
`;

// ─── Helpers ────────────────────────────────────────────────────────────────

function hexToHsl(hex) {
  const r = parseInt(hex.slice(1,3),16)/255, g = parseInt(hex.slice(3,5),16)/255, b = parseInt(hex.slice(5,7),16)/255;
  const max=Math.max(r,g,b),min=Math.min(r,g,b); let h=0,s=0; const l=(max+min)/2;
  if(max!==min){const d=max-min;s=l>0.5?d/(2-max-min):d/(max+min);
    switch(max){case r:h=((g-b)/d+(g<b?6:0))/6;break;case g:h=((b-r)/d+2)/6;break;case b:h=((r-g)/d+4)/6;}}
  return `${Math.round(h*360)} ${Math.round(s*100)}% ${Math.round(l*100)}%`;
}

function hslParts(hex) {
  const hsl = hexToHsl(hex);
  const [h, s, l] = hsl.split(' ');
  return { h: h, s: parseInt(s), l: parseInt(l), hsl };
}

function buildLightTint(hex) {
  const { h, s } = hslParts(hex);
  return `${h} ${Math.round(s * 0.4)}% 93%`;
}

function buildSectionAlt(hex) {
  const { h, s } = hslParts(hex);
  return `${h} ${Math.round(s * 0.2)}% 97%`;
}

// ─── Trade colour palettes ───────────────────────────────────────────────────

function pickColorScheme(trade) {
  const t = (trade || '').toLowerCase();
  const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  if (t.includes('plumb') || t.includes('heat') || t.includes('boiler') || t.includes('drain')) {
    return pick([
      { primary: '#1E3A8A', accent: '#F97316', background: '#F9FAFB' },
      { primary: '#2563EB', accent: '#0EA5E9', background: '#FFFFFF' },
      { primary: '#0F172A', accent: '#38BDF8', background: '#F8FAFC' },
    ]);
  }
  if (t.includes('electr')) {
    return pick([
      { primary: '#92400E', accent: '#F59E0B', background: '#FFFBEB' },
      { primary: '#78350F', accent: '#FBBF24', background: '#FEF3C7' },
      { primary: '#1C1917', accent: '#F59E0B', background: '#FAFAF9' },
    ]);
  }
  if (t.includes('land') || t.includes('garden')) {
    return pick([
      { primary: '#166534', accent: '#84CC16', background: '#F0FDF4' },
      { primary: '#15803D', accent: '#F59E0B', background: '#FEFCE8' },
      { primary: '#14532D', accent: '#EAB308', background: '#FAFAF9' },
    ]);
  }
  if (t.includes('roof')) {
    return { primary: '#1F2937', accent: '#DC2626', background: '#F9FAFB' };
  }
  if (t.includes('paint') || t.includes('decor')) {
    return pick([
      { primary: '#4C1D95', accent: '#F59E0B', background: '#FAF5FF' },
      { primary: '#5B21B6', accent: '#EC4899', background: '#FDF4FF' },
      { primary: '#3B0764', accent: '#A78BFA', background: '#F5F3FF' },
    ]);
  }
  if (t.includes('carpent') || t.includes('joiner') || t.includes('door') || t.includes('window')) {
    return pick([
      { primary: '#78350F', accent: '#D97706', background: '#FFFBEB' },
      { primary: '#92400E', accent: '#F59E0B', background: '#FEF3C7' },
      { primary: '#431407', accent: '#EA580C', background: '#FFF7ED' },
    ]);
  }
  if (t.includes('build') || t.includes('construct')) {
    return pick([
      { primary: '#1F2937', accent: '#F59E0B', background: '#F9FAFB' },
      { primary: '#374151', accent: '#F97316', background: '#FFFFFF' },
      { primary: '#111827', accent: '#D97706', background: '#FAFAFA' },
    ]);
  }
  if (t.includes('tile') || t.includes('floor')) {
    return pick([
      { primary: '#0F766E', accent: '#F59E0B', background: '#F0FDFA' },
      { primary: '#0D9488', accent: '#F97316', background: '#CCFBF1' },
      { primary: '#134E4A', accent: '#FCD34D', background: '#F0FDFA' },
    ]);
  }
  // Default — neutral dark + amber
  return { primary: '#1F2937', accent: '#F59E0B', background: '#F9FAFB' };
}

// ─── Image keyword maps (Unsplash photo IDs) ────────────────────────────────

const KEYWORD_PHOTOS = {
  // Service-specific (checked first — more precise)
  bathroom:   'photo-1552321554-5fefe8c9ef14',
  kitchen:    'photo-1556909114-f6e7ad7d3136',
  rewir:      'photo-1621905251189-08b45d6a269e',
  solar:      'photo-1509391366360-2e959784a276',
  underfloor: 'photo-1558618047-3d83d8e47a87',
  driveway:   'photo-1507003211169-0a1dd7228f2d',
  patio:      'photo-1416879595882-3373a0480b5b',
  conserv:    'photo-1581578731548-c64695cc6952',
  extension:  'photo-1503387762-592deb58ef4e',
  gutter:     'photo-1632759145351-1d592919f522',
  chimney:    'photo-1600585154526-990dced4db0d',
  'flat roof': 'photo-1632759145351-1d592919f522',
  tile:       'photo-1632759145351-1d592919f522',
  // Trade-level fallbacks
  plumb:      'photo-1584466977773-e2f036ef4eb5',
  pipe:       'photo-1584466977773-e2f036ef4eb5',
  drain:      'photo-1584466977773-e2f036ef4eb5',
  heat:       'photo-1558618666-fcd25c85cd64',
  boiler:     'photo-1558618666-fcd25c85cd64',
  electr:     'photo-1621905251189-08b45d6a269e',
  roof:       'photo-1632759145351-1d592919f522',
  carpent:    'photo-1581578731548-c64695cc6952',
  joiner:     'photo-1581578731548-c64695cc6952',
  door:       'photo-1581578731548-c64695cc6952',
  window:     'photo-1581578731548-c64695cc6952',
  paint:      'photo-1562259949-e8e7689d7828',
  decor:      'photo-1562259949-e8e7689d7828',
  build:      'photo-1503387762-592deb58ef4e',
  construct:  'photo-1503387762-592deb58ef4e',
  landscape:  'photo-1416879595882-3373a0480b5b',
  garden:     'photo-1416879595882-3373a0480b5b',
  floor:      'photo-1582268611958-ebfd161ef9cf',
  tile:       'photo-1558618047-3d83d8e47a87',
  drive:      'photo-1507003211169-0a1dd7228f2d',
  pave:       'photo-1507003211169-0a1dd7228f2d',
};
const DEFAULT_HERO_PHOTO = 'photo-1503387762-592deb58ef4e';

function toText(val) {
  if (!val) return '';
  if (typeof val === 'string') return val;
  // Research JSON sometimes returns service objects with a title field
  if (typeof val === 'object') return val.title || val.name || val.label || '';
  return String(val);
}

function getServiceIcon(serviceName) {
  const n = (serviceName || '').toLowerCase();
  if (n.includes('ground') || n.includes('excavat') || n.includes('earthwork') || n.includes('dig')) return 'Shovel';
  if (n.includes('plant hire') || n.includes('machinery') || n.includes('digger') || n.includes('dumper') || n.includes('haulage')) return 'Truck';
  if (n.includes('concrete') || n.includes('slab') || n.includes('foundation') || n.includes('structural')) return 'Layers';
  if (n.includes('tarmac') || n.includes('surfac') || n.includes('asphalt') || n.includes('driveway') || n.includes('pav')) return 'Milestone';
  if (n.includes('kerb') || n.includes('curb')) return 'MapPin';
  if (n.includes('drain') || n.includes('sewer') || n.includes('plumb') || n.includes('pipe') || n.includes('water') || n.includes('heat') || n.includes('boiler')) return 'Droplets';
  if (n.includes('electr') || n.includes('solar') || n.includes('wir') || n.includes('fuse')) return 'Zap';
  if (n.includes('roof') || n.includes('gutter') || n.includes('chimney') || n.includes('slate') || n.includes('flat roof')) return 'Home';
  if (n.includes('paint') || n.includes('decor') || n.includes('colour') || n.includes('color')) return 'Paintbrush';
  if (n.includes('landscape') || n.includes('garden') || n.includes('turf') || n.includes('lawn') || n.includes('outdoor')) return 'Leaf';
  if (n.includes('gas') || n.includes('flue') || n.includes('flame')) return 'Flame';
  if (n.includes('carpent') || n.includes('joiner') || n.includes('timber') || n.includes('door') || n.includes('window') || n.includes('wood')) return 'Hammer';
  if (n.includes('shed') || n.includes('barn') || n.includes('storage') || n.includes('steel')) return 'Warehouse';
  if (n.includes('project manag') || n.includes('consult') || n.includes('planning') || n.includes('design')) return 'ClipboardList';
  if (n.includes('renovat') || n.includes('extension') || n.includes('commercial') || n.includes('building') || n.includes('civil') || n.includes('construct')) return 'Building2';
  if (n.includes('tile') || n.includes('floor') || n.includes('tiling')) return 'Layers';
  if (n.includes('install') || n.includes('mainten') || n.includes('repair') || n.includes('service')) return 'Wrench';
  return 'HardHat';
}

function buildServicesGrid(r) {
  const services = (r.services || []).map((s) => ({
    icon: getServiceIcon(toText(s)),
    title: toText(s),
    description: (typeof s === 'object' && s.description) ? s.description : '',
  }));

  const iconSet = [...new Set(services.map((s) => s.icon))];
  const iconImport = iconSet.join(', ');

  // Build icon map string for runtime lookup
  const iconMapEntries = iconSet.map((ic) => `${ic}`).join(', ');

  const servicesJson = JSON.stringify(services, null, 2);

  return `import { ${iconImport} } from "lucide-react";
import type { LucideIcon } from "lucide-react";

const iconMap: Record<string, LucideIcon> = { ${iconMapEntries} };

interface Service {
  icon: string;
  title: string;
  description: string;
}

const services: Service[] = ${servicesJson};

const ServicesGrid = () => (
  <section className="py-24 bg-background">
    <div className="container">
      <div className="text-center mb-16">
        <h2 className="text-3xl md:text-4xl font-bold mb-4">Our Services</h2>
        <p className="text-muted-foreground max-w-2xl mx-auto text-base leading-relaxed">
          ${r.businessDescription || `Professional ${r.trade} services across ${r.town} and surrounding areas of Ireland.`}
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {services.map((service) => {
          const Icon = iconMap[service.icon] || HardHat;
          return (
            <div
              key={service.title}
              className="group p-8 rounded-xl border border-border bg-card hover:shadow-lg hover:border-accent/30 transition-all duration-300 cursor-default"
            >
              <div className="w-14 h-14 rounded-xl bg-accent/10 flex items-center justify-center mb-5 group-hover:bg-accent transition-colors duration-300">
                <Icon className="h-7 w-7 text-accent group-hover:text-accent-foreground transition-colors duration-300" />
              </div>
              <h3 className="font-bold text-lg mb-2 text-foreground">{service.title}</h3>
              <p className="text-sm text-muted-foreground leading-relaxed">{service.description}</p>
            </div>
          );
        })}
      </div>
    </div>
  </section>
);

export default ServicesGrid;
`;
}

function lookupPhotoId(text) {
  const t = toText(text).toLowerCase();
  for (const [keyword, id] of Object.entries(KEYWORD_PHOTOS)) {
    if (t.includes(keyword)) return id;
  }
  return DEFAULT_HERO_PHOTO;
}

// Step 7 — service-aware hero: check service list before falling back to trade name
async function downloadHeroImage(trade, services, workDir) {
  const serviceText = (services || []).map(toText).join(' ');
  // Service keywords take priority over trade name
  const photoId = lookupPhotoId(serviceText) !== DEFAULT_HERO_PHOTO
    ? lookupPhotoId(serviceText)
    : lookupPhotoId(trade);

  const url = `https://images.unsplash.com/${photoId}?w=1920&q=80&auto=format&fit=crop`;
  const destPath = path.join(workDir, 'src/assets/hero-shed.jpg');
  try {
    log(`Downloading hero image — ${photoId}`);
    const res = await axios.get(url, { responseType: 'arraybuffer', timeout: 30000 });
    fs.writeFileSync(destPath, Buffer.from(res.data));
    log('Hero image downloaded.');
  } catch (err) {
    log(`Hero image download failed (${err.message}) — keeping template image.`);
  }
}

// Steps 2 + 3 — map a service name/object to a stock image URL
function getServiceImage(service) {
  const id = lookupPhotoId(toText(service));
  return `https://images.unsplash.com/${id}?w=800&q=80&auto=format&fit=crop`;
}

async function callClaude(systemPrompt, userPrompt) {
  const fullSystem = systemPrompt
    ? DESIGN_SYSTEM_PROMPT + '\n\n' + systemPrompt
    : DESIGN_SYSTEM_PROMPT;
  const msg = await claude.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 8192,
    system: fullSystem,
    messages: [{ role: 'user', content: userPrompt }],
  });
  return msg.content[0].text;
}

function copyDirSync(src, dest) {
  if (!fs.existsSync(dest)) fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'paedarholohan') continue;
      if (entry.name === '.git') continue;
      copyDirSync(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function writeFile(workDir, relPath, content) {
  const fullPath = path.join(workDir, relPath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content, 'utf8');
}

function readFile(workDir, relPath) {
  return fs.readFileSync(path.join(workDir, relPath), 'utf8');
}

// ─── Content Generators ─────────────────────────────────────────────────────

function buildIndexHtml(r, repoName) {
  const siteUrl = `https://${process.env.GITHUB_USERNAME}.github.io/${repoName}`;
  const areas = (r.areaCoverageAreas || [r.town]).slice(0, 8);
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    name: r.businessName,
    '@id': siteUrl,
    url: siteUrl,
    telephone: r.phoneDisplay,
    email: r.email,
    address: {
      '@type': 'PostalAddress',
      addressLocality: r.town,
      addressCountry: 'IE',
    },
    areaServed: areas.map((a) => ({ '@type': 'AdministrativeArea', name: `Co. ${a}` })),
    description: r.metaDescription,
    priceRange: '$$',
  };

  const gaId = process.env.GOOGLE_ANALYTICS_ID || '';
  const gaSnippet = gaId ? `
    <script async src="https://www.googletagmanager.com/gtag/js?id=${gaId}"></script>
    <script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${gaId}');</script>` : '';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${r.metaTitle}</title>
    <meta name="description" content="${r.metaDescription}">
    <meta name="author" content="${r.businessName}" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${r.metaTitle}">
    <meta property="og:description" content="${r.metaDescription}">
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${r.metaTitle}">
    <meta name="twitter:description" content="${r.metaDescription}">
    <script type="application/ld+json">${JSON.stringify(schema)}</script>${gaSnippet}
    <script type="text/javascript">
      (function(l){if(l.search[1]==='/'){var decoded=l.search.slice(1).split('&').map(function(s){return s.replace(/~and~/g,'&')}).join('?');window.history.replaceState(null,null,l.pathname.slice(0,-1)+decoded+l.hash)}}(window.location))
    </script>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>`;
}

function buildViteConfig(repoName) {
  return `import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  base: "/${repoName}/",
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
`;
}

function build404Html(repoName) {
  return `<!DOCTYPE html>
<html>
<head>
<script>
  var l = window.location;
  l.replace(l.protocol+'//'+l.hostname+(l.port?':'+l.port:'')+
    l.pathname.split('/').slice(0,1+1).join('/')+'/?/'+
    l.pathname.slice(1).split('/').slice(1).join('/').replace(/&/g,'~and~')+
    (l.search?'&'+l.search.slice(1).replace(/&/g,'~and~'):'')+l.hash);
</script>
</head>
<body></body>
</html>`;
}

function buildGithubActionsWorkflow() {
  return `name: Deploy to GitHub Pages
on:
  push:
    branches: [main]
permissions:
  contents: read
  pages: write
  id-token: write
concurrency:
  group: pages
  cancel-in-progress: false
jobs:
  deploy:
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: \${{ steps.deployment.outputs.page_url }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'
      - run: npm install
      - run: npm run build
      - uses: actions/configure-pages@v4
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist
      - id: deployment
        uses: actions/deploy-pages@v4
`;
}

function buildAppTsx(r) {
  return `import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import Header from "./components/Header";
import Footer from "./components/Footer";
import StickyCallBar from "./components/StickyCallBar";
import Index from "./pages/Index";
import Services from "./pages/Services";
import About from "./pages/About";
import Contact from "./pages/Contact";
import Projects from "./pages/Projects";
import ProjectDetail from "./pages/ProjectDetail";
import NotFound from "./pages/NotFound";
import ScrollToTop from "./components/ScrollToTop";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <ScrollToTop />
        <Header />
        <main className="min-h-screen">
          <Routes>
            <Route path="/" element={<Index />} />
            <Route path="/services" element={<Services />} />
            <Route path="/projects" element={<Projects />} />
            <Route path="/projects/:id" element={<ProjectDetail />} />
            <Route path="/about" element={<About />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </main>
        <Footer />
        <StickyCallBar />
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
`;
}

function buildStickyCallBar(r) {
  return `import { Phone, MessageCircle } from "lucide-react";

const StickyCallBar = () => (
  <div className="fixed bottom-0 left-0 right-0 z-50 md:hidden">
    <div className="grid grid-cols-2 shadow-2xl">
      <a
        href="tel:${r.phoneRaw}"
        className="flex items-center justify-center gap-2 bg-primary text-primary-foreground py-4 font-semibold text-sm active:opacity-80 transition-opacity"
      >
        <Phone className="h-5 w-5" />
        Call Now
      </a>
      <a
        href="https://wa.me/${r.phoneWhatsapp}"
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center justify-center gap-2 bg-[#25D366] text-white py-4 font-semibold text-sm active:opacity-80 transition-opacity"
      >
        <MessageCircle className="h-5 w-5" />
        WhatsApp
      </a>
    </div>
  </div>
);

export default StickyCallBar;
`;
}

function buildSitemapXml(repoName) {
  const base = `https://${process.env.GITHUB_USERNAME}.github.io/${repoName}`;
  const pages = [
    { loc: `${base}/`, priority: '1.0' },
    { loc: `${base}/services`, priority: '0.8' },
    { loc: `${base}/projects`, priority: '0.7' },
    { loc: `${base}/about`, priority: '0.6' },
    { loc: `${base}/contact`, priority: '0.8' },
  ];
  const today = new Date().toISOString().split('T')[0];
  const urls = pages.map(({ loc, priority }) =>
    `  <url><loc>${loc}</loc><lastmod>${today}</lastmod><changefreq>monthly</changefreq><priority>${priority}</priority></url>`
  ).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`;
}

function buildRobotsTxt(repoName) {
  const base = `https://${process.env.GITHUB_USERNAME}.github.io/${repoName}`;
  return `User-agent: *\nAllow: /\nSitemap: ${base}/sitemap.xml\n`;
}

function buildCss(r) {
  const primaryHex = r.suggestedPrimaryColor || '#1F2937';
  const accentHex  = r.accentColor || '#F59E0B';
  const backgroundHex = r.backgroundColor || '#FFFFFF';

  const primaryHsl = hexToHsl(primaryHex);
  const accentHsl  = hexToHsl(accentHex);
  const lightTint  = buildLightTint(primaryHex);
  const accentTint = buildLightTint(accentHex);

  const { h, s, l } = hslParts(primaryHex);
  const { h: ah, s: as_, l: al } = hslParts(accentHex);

  // Section-alt: very light warm tint of primary — not plain grey
  const sectionAlt = `${h} ${Math.max(8, Math.round(s * 0.15))}% 96%`;

  const bgHsl = hexToHsl(backgroundHex);
  const primaryFg = l < 55 ? '0 0% 100%' : '0 0% 10%';
  const accentFg  = al < 55 ? '0 0% 100%' : '0 0% 10%';

  return `@import url('https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700;800;900&family=Open+Sans:wght@400;500;600;700&display=swap');

@tailwind base;
@tailwind components;
@tailwind utilities;

@layer base {
  :root {
    --background: ${bgHsl};
    --foreground: 220 15% 12%;

    --card: 0 0% 100%;
    --card-foreground: 220 15% 12%;

    --popover: 0 0% 100%;
    --popover-foreground: 220 15% 12%;

    /* Primary — headers, icons, subtle UI */
    --primary: ${primaryHsl};
    --primary-foreground: ${primaryFg};

    /* Accent — CTAs, buttons, highlights */
    --accent: ${accentHsl};
    --accent-foreground: ${accentFg};

    --secondary: ${lightTint};
    --secondary-foreground: 220 15% 12%;

    --muted: ${sectionAlt};
    --muted-foreground: 220 10% 40%;

    --destructive: 0 84.2% 60.2%;
    --destructive-foreground: 0 0% 100%;

    --border: ${h} ${Math.round(s * 0.12)}% 88%;
    --input: ${h} ${Math.round(s * 0.12)}% 88%;
    --ring: ${accentHsl};

    --radius: 0.5rem;

    --sidebar-background: 0 0% 98%;
    --sidebar-foreground: 220 15% 12%;
    --sidebar-primary: ${primaryHsl};
    --sidebar-primary-foreground: ${primaryFg};
    --sidebar-accent: ${accentTint};
    --sidebar-accent-foreground: 220 15% 12%;
    --sidebar-border: ${h} ${Math.round(s * 0.12)}% 88%;
    --sidebar-ring: ${accentHsl};

    /* Custom tokens */
    --brand-green: ${primaryHsl};
    --brand-green-light: ${lightTint};
    --brand-accent: ${accentHsl};
    --brand-accent-light: ${accentTint};
    --brand-dark: 220 15% 12%;
    --brand-steel: 220 10% 55%;
    --section-alt: ${sectionAlt};

    /* Hero gradient — primary at top fading to near-black at bottom */
    --hero-overlay: linear-gradient(
      to bottom,
      hsla(${h}, ${s}%, ${Math.min(l, 30)}%, 0.7) 0%,
      hsla(220, 15%, 8%, 0.88) 100%
    );
  }
}

@layer base {
  * { @apply border-border; }
  body { @apply bg-background text-foreground font-body antialiased; }
  h1, h2, h3, h4, h5, h6 { @apply font-heading font-bold tracking-tight; }
}

@layer utilities {
  .text-balance { text-wrap: balance; }

  /* Hero: primary-tinted gradient overlay for depth */
  .hero-gradient {
    background: linear-gradient(
      to bottom,
      hsla(${h}, ${s}%, ${Math.min(l, 30)}%, 0.7) 0%,
      hsla(220, 15%, 8%, 0.88) 100%
    );
  }

  /* Section alternation: light warm tint, never flat grey */
  .section-alt {
    background-color: hsl(${sectionAlt});
  }

  /* Accent button utility */
  .btn-accent {
    background-color: hsl(var(--accent));
    color: hsl(var(--accent-foreground));
  }
  .btn-accent:hover {
    background-color: hsla(${ah}, ${as_}%, ${Math.max(al - 8, 10)}%, 1);
  }
}
`;
}

// ─── Claude-powered component generators ────────────────────────────────────

async function generateComponents(r, hasPhotos, hasLogo) {
  log('Generating component content via Claude...');

  const system = `You are a senior React TypeScript developer building a tradesman website.

TECHNICAL RULES:
- This is a Vite + React Router app — NOT Next.js
- NEVER import from "next/link", "next/router", "next/navigation", or any "next/*" package
- Navigation links ALWAYS use: import { Link } from "react-router-dom"; with <Link to="...">
- Buttons that are links ALWAYS use: <Button asChild><Link to="...">text</Link></Button>
- Use Tailwind for all styling — no inline style objects except where unavoidable
- Keep code clean and production-ready
- Return ONLY valid TSX file contents — no markdown fences, no commentary

ALLOWED IMPORTS ONLY — do not import anything outside this list:
- react, react-dom
- react-router-dom
- lucide-react
- @/components/ui/* (button, input, textarea, card, badge, etc.)
- @/components/* (Header, Footer, CTASection, etc.)
- @/hooks/use-toast
- @/lib/utils
- @/assets/* (images only)
- @/data/projects

FORBIDDEN IMPORTS — NEVER use these:
- react-helmet, react-helmet-async
- next/*, @next/*
- framer-motion, react-spring, gsap
- axios, lodash, moment, date-fns
- @tanstack/react-query (only used in App.tsx root)
- Any package not in the list above

CRITICAL — PAGE COMPONENTS MUST NEVER IMPORT HEADER OR FOOTER:
- NEVER: import Header from "@/components/Header"
- NEVER: import Footer from "@/components/Footer"
- NEVER render <Header /> or <Footer /> inside any page component
- App.tsx already wraps all routes with a global <Header /> and <Footer />
- Importing them inside a page causes the header/footer to appear TWICE on screen

COLOR SYSTEM — READ CAREFULLY:
The site has TWO brand colors set as CSS variables:
  --primary  → used for headers, nav, icon backgrounds, subtle UI chrome
  --accent   → used for ALL buttons, CTAs, and key highlights — this is the eye-catching color

RULES:
- Primary buttons and CTAs MUST use: bg-accent text-accent-foreground (NOT bg-primary)
- "Get a Free Quote", "Call Now", "Send Enquiry" — always bg-accent
- Section headings, icon circles, trust badges — use bg-primary or text-primary
- Alternating sections use the section-alt utility class (a warm tinted background, not grey)
- NEVER use Tailwind default palette classes (bg-blue-500, text-gray-600, etc.)
- NEVER hardcode hex, rgb, or hsl values
- Use ONLY: bg-primary, text-primary, bg-accent, text-accent-foreground, bg-muted, bg-secondary, bg-card, text-foreground, text-muted-foreground, bg-brand-green-light, bg-brand-accent-light, section-alt, and opacity variants thereof
- Components must be fully color-agnostic — the branding agent may override CSS variables later`;

  const clientContext = `
Business: ${r.businessName}
Trade: ${r.trade}
Town: ${r.town}
Primary color (headers, icons, UI chrome): ${r.suggestedPrimaryColor} — use via bg-primary / text-primary
Accent color (ALL buttons, CTAs, highlights): ${r.accentColor} — use via bg-accent / text-accent-foreground
Phone display: ${r.phoneDisplay}
Phone raw (no spaces): ${r.phoneRaw}
Phone WhatsApp (intl): ${r.phoneWhatsapp}
Email: ${r.email}
Hero headline: ${r.heroHeadline}
Hero subheadline: ${r.heroSubheadline}
Tagline: ${r.tagline}
Services: ${JSON.stringify(r.services, null, 2)}
ServiceDetails: ${JSON.stringify(r.serviceDetails, null, 2)}
About text: ${r.aboutText}
Why choose paragraph: ${r.whyChooseParagraph}
Why choose reasons: ${JSON.stringify(r.whyChooseReasons)}
Areas: ${JSON.stringify(r.areaCoverageAreas)}
CTA headline: ${r.ctaHeadline}
CTA description: ${r.ctaDescription}
Footer description: ${r.footerDescription}
Testimonials: ${JSON.stringify(r.testimonials, null, 2)}
About items: ${JSON.stringify(r.aboutItems, null, 2)}
Trade cert section: ${JSON.stringify(r.tradeCertSection, null, 2)}
Has photos: ${hasPhotos}
`;

  // Services grid is hardcoded — reliable icon mapping, no Claude variability
  const servicesGrid = buildServicesGrid(r);

  const [header, hero, servicesPage, whyChoose, areas, cta, footer, tams, testimonials, faq, about, contact] = await Promise.all([
    generateHeader(system, clientContext, r, hasLogo),
    generateHero(system, clientContext, r),
    generateServicesPage(system, clientContext, r),
    generateWhyChooseUs(system, clientContext, r),
    generateAreasSection(system, clientContext, r),
    generateCTASection(system, clientContext, r),
    generateFooter(system, clientContext, r),
    generateTradeSection(system, clientContext, r),
    generateTestimonials(system, clientContext, r),
    generateFAQ(system, clientContext, r),
    generateAboutPage(system, clientContext, r),
    generateContactPage(system, clientContext, r),
  ]);

  // Polish the four most visible components
  log('Refining key components...');
  const [refinedHero, refinedServicesGrid, refinedHeader, refinedFooter] = await Promise.all([
    refineDesign(hero),
    refineDesign(servicesGrid),
    refineDesign(header),
    refineDesign(footer),
  ]);

  return {
    header: refinedHeader,
    hero: refinedHero,
    servicesGrid: refinedServicesGrid,
    servicesPage,
    whyChoose,
    areas,
    cta,
    footer: refinedFooter,
    tams,
    testimonials,
    faq,
    about,
    contact,
  };
}

function splitBusinessName(name) {
  // Split on " & " first — most natural break point
  if (name.includes(' & ')) {
    const idx = name.indexOf(' & ');
    return { main: name.slice(0, idx), secondary: name.slice(idx + 1) };
  }
  const words = name.trim().split(/\s+/);
  if (words.length <= 2) return { main: name, secondary: '' };
  // 3+ words: last word becomes the secondary line
  return { main: words.slice(0, -1).join(' '), secondary: words[words.length - 1] };
}

async function generateHeader(system, ctx, r, hasLogo) {
  const { main, secondary } = splitBusinessName(r.businessName);

  const brandMark = hasLogo
    ? `{/* Logo image */}
          <Link to="/" className="flex items-center">
            <img src={logo} alt="${r.businessName}" className="h-14 md:h-16 w-auto object-contain" />
          </Link>`
    : `{/* Text wordmark — no icon, no box */}
          <Link to="/" className="flex flex-col leading-tight group">
            <span className="font-heading font-bold text-lg tracking-tight text-foreground group-hover:text-primary transition-colors">
              ${main}
            </span>${secondary ? `
            <span className="text-xs font-medium text-muted-foreground tracking-wide uppercase">
              ${secondary}
            </span>` : ''}
            <span className="block h-0.5 w-8 bg-accent mt-0.5 rounded-full" />
          </Link>`;

  const logoImport = hasLogo ? '\nimport logo from "@/assets/logo.png";' : '';

  return callClaude(system, `${ctx}

Write src/components/Header.tsx for this client.

CRITICAL HEADER DESIGN LOGIC:

1. HEADER BACKGROUND
* DEFAULT: use bg-background (white/light header) for a clean, modern look
* Use bg-primary ONLY IF the logo is white/light-coloured and would disappear on white,
  OR the brand is clearly dark-themed (black, navy, dark slate)
* If the logo works on white → keep header white
* Do NOT blindly apply brand colour to the header — readability comes first

2. LOGO SIZE (VERY IMPORTANT)
* Logo must be clearly readable and prominent
* Use: className="h-14 md:h-16 w-auto object-contain"
* Never use small logos (h-8, h-10, h-12 etc)
* Logo should feel like a real brand

3. NAVIGATION STYLE
* White header: text-foreground hover:text-accent active:text-accent border-b-2 border-accent
* Dark header: text-white/80 hover:text-accent active:text-accent border-b-2 border-accent

4. HEADER LAYOUT
Layout must be: [ LOGO LEFT ]   [ NAV CENTER/RIGHT ]   [ CTA BUTTON RIGHT ]
* Clean spacing (py-4 or py-5)
* Balanced horizontal layout

5. CTA BUTTON
* MUST use: bg-accent text-accent-foreground
* Styling: px-6 py-3 font-semibold rounded-md
* Must stand out regardless of header background

6. VISUAL GOAL
The header must look professional and clean. A well-designed white header with strong accent
accents is often more premium than a dark header. Choose based on what looks best for this brand.
STICKY HEADER STRUCTURE (CRITICAL — prevents double header bug):
The ENTIRE header including the top bar AND main nav MUST be inside ONE single element:
  <header className="sticky top-0 z-50 ...">
    <div>{/* top bar */}</div>
    <div>{/* main nav */}</div>
  </header>
NEVER put the top bar outside the sticky header. NEVER make two separate sticky elements.
If the top bar is outside the <header>, the header will appear twice on scroll.
Keep the exact same structure as the original (sticky header, top bar, mobile menu, nav links).

Required imports:
  import { useState } from "react";
  import { Link, useLocation } from "react-router-dom";
  import { Phone, Menu, X } from "lucide-react";
  import { Button } from "@/components/ui/button";${logoImport}

BRAND MARK — copy this JSX exactly into the header brand area, do not change it:
${brandMark}

DO NOT use any icons, emoji, coloured boxes, or decorative shapes for the brand mark.
DO NOT import or render any icon in the brand area.

const navLinks = [
  { to: "/", label: "Home" },
  { to: "/services", label: "Services" },
  { to: "/projects", label: "Projects" },
  { to: "/about", label: "About" },
  { to: "/contact", label: "Contact" },
];

Replace:
- Top bar text with the tagline: "${r.tagline}"
- All phone numbers with ${r.phoneDisplay} / href="tel:${r.phoneRaw}"
Keep all className, structure, and mobile-menu logic identical.`);
}

async function generateHero(system, ctx, r) {
  const headline = r.heroHeadline;
  const mid = Math.floor(headline.length / 2);
  const spaceIdx = headline.indexOf(' ', mid);
  const line1 = headline.slice(0, spaceIdx > 0 ? spaceIdx : mid);
  const line2 = headline.slice(spaceIdx > 0 ? spaceIdx + 1 : mid);

  // Accent the last word of line2 — Lovable-style visual punch
  const lastSpace = line2.lastIndexOf(' ');
  const line2Body = lastSpace > 0 ? line2.slice(0, lastSpace) + ' ' : '';
  const line2Accent = lastSpace > 0 ? line2.slice(lastSpace + 1) : line2;

  return `import { Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Link } from "react-router-dom";
import heroImage from "@/assets/hero-shed.jpg";

const HeroSection = () => {
  return (
    <section className="relative min-h-[90vh] flex items-center">
      <div
        className="absolute inset-0 bg-cover bg-center bg-no-repeat"
        style={{ backgroundImage: \`url(\${heroImage})\` }}
      />
      <div className="absolute inset-0 hero-gradient" />

      <div className="relative container py-28">
        <div className="max-w-3xl">
          <p className="text-sm font-semibold uppercase tracking-widest text-accent mb-5 opacity-90">
            ${r.trade} · ${r.town}
          </p>
          <h1 className="text-5xl md:text-6xl lg:text-7xl font-black text-white leading-[1.05] tracking-tight mb-6">
            ${line1}<br />
            ${line2Body}<span className="text-accent">${line2Accent}</span>
          </h1>
          <p className="text-lg md:text-xl text-white/80 mb-10 leading-relaxed max-w-xl">
            ${r.heroSubheadline}
          </p>
          <div className="flex flex-col sm:flex-row gap-4">
            <Button asChild size="lg" className="bg-accent text-accent-foreground hover:opacity-90 font-bold shadow-lg px-8 py-4 h-auto text-base rounded-lg">
              <Link to="/contact">Get a Free Quote</Link>
            </Button>
            <Button asChild size="lg" className="bg-white/15 border border-white/40 text-white hover:bg-white/25 font-semibold px-8 py-4 h-auto text-base rounded-lg transition-colors">
              <a href="tel:${r.phoneRaw}" className="flex items-center gap-2">
                <Phone className="h-5 w-5" />
                Call ${r.phoneDisplay}
              </a>
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
};

export default HeroSection;
`;
}

async function generateServicesGrid(system, ctx, r) {
  return callClaude(system, `${ctx}

Write src/components/ServicesGrid.tsx for this client.
Use the services array from the client data (6 services).
Pick an appropriate lucide-react icon for each service based on the trade.

DESIGN REQUIREMENTS for this component:
- Clean card layout with consistent spacing (p-6 on all cards)
- Subtle hover effects only: slight shadow lift + border color change (hover:border-primary/30)
- Professional, not flashy — no gradients, no heavy animations
- Icon design:
  * Default: icon container bg-accent/10, icon text-accent
  * On hover: container bg-accent, icon text-accent-foreground
  * This must look clean and modern — no grey dull icons
- Typography hierarchy: bold title, small muted description
- Section intro: centered h2 + a one-line trade-appropriate subtitle

Keep the exact same JSX structure as this original — only change the data and ensure design rules above are met:

import { Home, Warehouse, Tractor, Car, Building2, Wrench } from "lucide-react";

const services = [
  { icon: Home, title: "...", description: "..." },
  ...
];

const ServicesGrid = () => (
  <section className="py-20">
    <div className="container">
      <div className="text-center mb-14">
        <h2 className="text-3xl md:text-4xl font-bold mb-4">Our Services</h2>
        <p className="text-muted-foreground max-w-2xl mx-auto">
          Trade-appropriate one liner about what they offer.
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {services.map((service) => (
          <div key={service.title} className="group p-6 rounded-lg border bg-card hover:shadow-lg hover:border-primary/30 transition-all duration-300">
            <div className="w-12 h-12 rounded-lg bg-brand-green-light flex items-center justify-center mb-4 group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
              <service.icon className="h-6 w-6 text-primary group-hover:text-primary-foreground" />
            </div>
            <h3 className="font-heading font-bold text-lg mb-2">{service.title}</h3>
            <p className="text-sm text-muted-foreground leading-relaxed">{service.description}</p>
          </div>
        ))}
      </div>
    </div>
  </section>
);

export default ServicesGrid;`);
}

async function generateServicesPage(system, ctx, r) {
  return callClaude(system, `${ctx}

Write src/pages/Services.tsx for this client.
Use the serviceDetails array (6 items). Each has: title, seo, description, features (5 items).
Pick appropriate lucide-react icons.
Import CTASection from "@/components/CTASection".

CRITICAL — FORBIDDEN IMPORTS (will break the site):
- NEVER import Header from "@/components/Header"
- NEVER import Footer from "@/components/Footer"
- NEVER render <Header /> or <Footer /> inside this page
- App.tsx already handles the global header and footer — importing them here causes the header to appear TWICE

Structure for the page:
1. A hero/banner section with bg-primary text-primary-foreground (page title + subtitle)
2. A grid/list of service detail cards, each with:
   - Left column: icon + title, SEO badge, description paragraph
   - Right column: "What's Included:" list with features (CheckCircle2 icons in text-accent)
3. CTASection component at the bottom

Return the full file content. No markdown fences.`);
}

async function generateWhyChooseUs(system, ctx, r) {
  const reasons = r.whyChooseReasons || [
    'Free No-Obligation Quotes', 'Fully Insured', 'Quality Workmanship',
    'Competitive Pricing', 'Professional Team', 'Local & Reliable',
    'Wide Coverage Area', 'Customer Satisfaction Guaranteed',
  ];
  return `import { CheckCircle2 } from "lucide-react";

const reasons = ${JSON.stringify(reasons, null, 2)};

const WhyChooseUs = () => {
  return (
    <section className="py-20 section-alt">
      <div className="container">
        <div className="grid md:grid-cols-2 gap-12 items-center">
          <div>
            <h2 className="text-3xl md:text-4xl font-bold mb-6">
              Why Choose ${r.businessName}?
            </h2>
            <p className="text-muted-foreground mb-8 leading-relaxed">
              ${r.whyChooseParagraph}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {reasons.map((reason) => (
                <div key={reason} className="flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 text-accent shrink-0" />
                  <span className="text-sm font-medium">{reason}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="relative">
            <div className="bg-primary rounded-lg p-8 text-primary-foreground">
              <h3 className="text-2xl font-bold mb-4">Get Your Free Quote Today</h3>
              <p className="opacity-90 mb-6">
                Tell us what you need and we'll provide a competitive quote with no obligation.
              </p>
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 shrink-0" />
                  <span>No hidden costs</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 shrink-0" />
                  <span>Free site assessment</span>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 shrink-0" />
                  <span>All jobs catered for</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default WhyChooseUs;
`;
}

async function generateAreasSection(system, ctx, r) {
  const areas = r.areaCoverageAreas || ['Dublin', 'Meath', 'Kildare', 'Wicklow', 'Louth', 'Wexford', 'Westmeath', 'Offaly', 'Laois', 'Cavan', 'Monaghan', 'Longford'];
  return `import { MapPin } from "lucide-react";

const areas = ${JSON.stringify(areas, null, 2)};

const AreasSection = () => {
  return (
    <section className="py-20 section-alt">
      <div className="container">
        <div className="text-center mb-12">
          <h2 className="text-3xl md:text-4xl font-bold mb-4">Areas We Cover</h2>
          <p className="text-muted-foreground max-w-2xl mx-auto">
            We provide ${r.trade} services across ${r.town} and surrounding counties.
          </p>
        </div>

        <div className="flex flex-wrap justify-center gap-3 max-w-3xl mx-auto mb-8">
          {areas.map((area) => (
            <div key={area} className="flex items-center gap-1.5 px-4 py-2 rounded-full border border-border bg-card text-sm font-medium hover:border-accent/40 hover:bg-accent/5 transition-colors">
              <MapPin className="h-3.5 w-3.5 text-accent shrink-0" />
              Co. {area}
            </div>
          ))}
        </div>

        <p className="text-center text-sm font-semibold text-accent">
          We operate nationwide across Ireland.
        </p>
      </div>
    </section>
  );
};

export default AreasSection;
`;
}

async function generateCTASection(system, ctx, r) {
  return `import { Phone, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Link } from "react-router-dom";

const CTASection = () => {
  return (
    <section className="py-20 bg-primary text-primary-foreground">
      <div className="container text-center">
        <h2 className="text-3xl md:text-4xl font-bold mb-4">${r.ctaHeadline}</h2>
        <p className="text-lg opacity-90 mb-8 max-w-xl mx-auto">
          ${r.ctaDescription}
        </p>

        <div className="flex flex-col sm:flex-row gap-4 justify-center mb-10">
          <Button variant="heroOutline" asChild>
            <a href="tel:${r.phoneRaw}">
              <Phone className="h-5 w-5" />
              Call ${r.phoneDisplay}
            </a>
          </Button>
          <Button variant="heroOutline" asChild>
            <Link to="/contact">Get a Free Quote</Link>
          </Button>
        </div>

        <div className="flex flex-col sm:flex-row gap-6 justify-center text-sm opacity-80">
          <a href="tel:${r.phoneRaw}" className="flex items-center gap-2 justify-center hover:opacity-100 transition-opacity">
            <Phone className="h-4 w-4" /> ${r.phoneDisplay}
          </a>
          <a href="mailto:${r.email}" className="flex items-center gap-2 justify-center hover:opacity-100 transition-opacity">
            <Mail className="h-4 w-4" /> ${r.email}
          </a>
        </div>
      </div>
    </section>
  );
};

export default CTASection;
`;
}

async function generateFooter(system, ctx, r) {
  const areas = (r.areaCoverageAreas || []).slice(0, 6);
  return `import { Phone, Mail, MapPin } from "lucide-react";
import { Link } from "react-router-dom";

const Footer = () => {
  return (
    <footer className="bg-foreground text-background">
      <div className="container py-14">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-10">

          {/* Brand column */}
          <div>
            <h4 className="font-heading font-bold text-lg mb-3 text-accent">${r.businessName}</h4>
            <p className="text-sm opacity-70 leading-relaxed mb-5">
              ${r.footerDescription}
            </p>
            <div className="space-y-2 text-sm opacity-80">
              <a href="tel:${r.phoneRaw}" className="flex items-center gap-2 hover:opacity-100 transition-opacity">
                <Phone className="h-4 w-4 text-accent shrink-0" />
                ${r.phoneDisplay}
              </a>
              <a href="mailto:${r.email}" className="flex items-center gap-2 hover:opacity-100 transition-opacity">
                <Mail className="h-4 w-4 text-accent shrink-0" />
                ${r.email}
              </a>
            </div>
          </div>

          {/* Service areas */}
          <div>
            <h4 className="text-xs font-semibold tracking-widest uppercase text-accent mb-4">Service Areas</h4>
            <ul className="space-y-1.5 text-sm opacity-70">
              ${areas.map((a) => `<li>Co. ${a}</li>`).join('\n              ')}
              <li className="opacity-50 italic text-xs mt-2">Nationwide coverage available</li>
            </ul>
          </div>

          {/* Contact */}
          <div>
            <h4 className="text-xs font-semibold tracking-widest uppercase text-accent mb-4">Contact</h4>
            <ul className="space-y-3 text-sm opacity-70">
              <li>
                <a href="tel:${r.phoneRaw}" className="flex items-center gap-2 hover:opacity-100 transition-opacity">
                  <Phone className="h-4 w-4 text-accent shrink-0" />
                  ${r.phoneDisplay}
                </a>
              </li>
              <li>
                <a href="mailto:${r.email}" className="flex items-center gap-2 hover:opacity-100 transition-opacity">
                  <Mail className="h-4 w-4 text-accent shrink-0" />
                  ${r.email}
                </a>
              </li>
              <li className="flex items-start gap-2">
                <MapPin className="h-4 w-4 text-accent shrink-0 mt-0.5" />
                <span>${r.town}, Ireland</span>
              </li>
            </ul>
          </div>

        </div>

        <div className="border-t border-background/10 mt-12 pt-6 text-center text-xs opacity-40">
          © {new Date().getFullYear()} ${r.businessName}. All rights reserved.
        </div>
      </div>
    </footer>
  );
};

export default Footer;
`;
}

async function generateTradeSection(system, ctx, r) {
  const cert = r.tradeCertSection || {};
  return callClaude(system, `${ctx}

Write src/components/TAMSSection.tsx — a trade trust/credentials section for this client.
The component MUST be named TAMSSection (keep the export name to avoid changing imports).

The section should highlight: ${cert.headline || 'Professional & Insured Service'}
Body: ${cert.body || 'We are fully insured and professionally qualified.'}
3 badge/trust points: ${JSON.stringify(cert.badges || ['Fully Insured', 'Free Quotes', 'Professional Service'])}
CTA button text: "${cert.ctaText || 'Ask About Our Services'}"

Use this structure (keep classNames matching the site style):
- Centered section with a coloured icon circle at top
- h2 headline
- 1-2 paragraph body text
- Large CTA button linking to /contact
- 3 badge columns with CheckCircle2 icons below
- Primary bg tint: bg-primary/[0.04] border-y border-primary/10

Use lucide-react icons appropriate for the trade.
CRITICAL IMPORTS — use exactly these, never next/link or anything else:
  import { CheckCircle2, <TradeIcon> } from "lucide-react";
  import { Button } from "@/components/ui/button";
  import { Link } from "react-router-dom";

CTA button must use the asChild pattern:
  <Button asChild size="lg" className="mb-12 px-8 py-6 h-auto font-semibold shadow-lg">
    <Link to="/contact">{ctaText}</Link>
  </Button>

Return the full file content only.`);
}

async function refineDesign(code) {
  return callClaude('', `You are a senior UI/UX designer refining a React component for a premium tradesman website.

Your job is to make this component look polished, modern, and professionally designed — closing the gap between raw AI output and a real agency build.

IMPROVE these things:
- Spacing consistency: section py-20 to py-28, cards p-6 to p-8, gaps gap-4 to gap-6
- Typography hierarchy: hero h1 text-4xl+, section h2 text-3xl+, correct font-weights and line-heights
- Layout balance: even padding, aligned grids, generous breathing room between elements
- Depth and polish: rounded-xl on cards, shadow-sm default + hover:shadow-lg, smooth transition-all duration-300
- Heading separation: ensure mb-4 to mb-6 below every heading before body text
- Button polish: primary CTAs px-8 py-3 font-bold shadow-lg, secondary CTAs clearly distinct

ENSURE:
- UI feels spacious and premium — no cramped layouts
- Clear visual hierarchy at a glance
- Cards feel elevated and interactive (hover states present)
- Section headings have enough breathing room

CRITICAL — DO NOT change colours:
- Do NOT add, remove, or alter any color classes
- bg-accent is correct for CTA buttons — never change to bg-primary
- Do NOT introduce Tailwind default palette (bg-blue-500, text-gray-600, etc.)
- Do NOT hardcode hex, rgb(), or hsl() values
- Only use CSS variable classes already present in the code

DO NOT:
- Change imports, component names, or exported identifiers
- Alter any text content or data
- Add new sections, components, or restructure the layout
- Change the component's logic or state

Return the full updated file content only — no markdown fences, no commentary:

${code}`);
}

async function generateFAQ(system, ctx, r) {
  const raw = await callClaude(system, `${ctx}

Write src/components/FAQSection.tsx for this client.
Generate exactly 6 FAQ items specific to the trade (${r.trade}) and location (${r.town}, Ireland).
Make the questions realistic — things a local homeowner or business owner would actually search for.
Include at least one question about pricing, one about how quickly they respond, and one about their service area.

Use this exact structure:
import { useState } from "react";
import { ChevronDown } from "lucide-react";

const faqs = [
  { q: "...", a: "..." },
  ...
];

const FAQSection = () => {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <section className="py-20">
      <div className="container max-w-3xl">
        <div className="text-center mb-14">
          <h2 className="text-3xl md:text-4xl font-bold mb-4">Frequently Asked Questions</h2>
        </div>
        <div className="divide-y divide-border">
          {faqs.map((faq, i) => (
            <div key={i}>
              <button
                onClick={() => setOpen(open === i ? null : i)}
                className="w-full flex items-center justify-between py-5 text-left gap-4 hover:text-primary transition-colors"
              >
                <span className="font-semibold">{faq.q}</span>
                <ChevronDown className={\`h-5 w-5 shrink-0 transition-transform \${open === i ? "rotate-180" : ""}\`} />
              </button>
              {open === i && (
                <p className="pb-5 text-muted-foreground leading-relaxed">{faq.a}</p>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default FAQSection;

Return the full file content only. Also add JSON-LD FAQ schema inside a <script type="application/ld+json"> tag rendered via dangerouslySetInnerHTML in the component — use the @type FAQPage schema with the 6 Q&As.`);
  return raw;
}

async function generateTestimonials(system, ctx, r) {
  const testimonials = r.testimonials || [
    { text: 'Excellent service, very professional and tidy.', author: 'Customer, Co. Dublin' },
    { text: 'Great work, competitive price, highly recommended.', author: 'Customer, Co. Meath' },
    { text: 'Came out quickly, sorted the job perfectly.', author: 'Customer, Co. Kildare' },
  ];
  return `import { Star } from "lucide-react";

const testimonials = ${JSON.stringify(testimonials, null, 2)};

const TestimonialsSection = () => {
  return (
    <section className="py-20 section-alt">
      <div className="container">
        <div className="text-center mb-14">
          <h2 className="text-3xl md:text-4xl font-bold mb-4">What Our Customers Say</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {testimonials.map((t, i) => (
            <div key={i} className="bg-card rounded-lg p-6 border shadow-sm">
              <div className="flex gap-0.5 mb-4">
                {[...Array(5)].map((_, j) => (
                  <Star key={j} className="h-5 w-5 fill-primary text-primary" />
                ))}
              </div>
              <p className="text-sm leading-relaxed mb-4 italic text-muted-foreground">"{t.text}"</p>
              <p className="text-sm font-semibold">– {t.author}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default TestimonialsSection;
`;
}

async function generateAboutPage(system, ctx, r) {
  const items = r.aboutItems || [
    { title: 'Quality Workmanship', desc: 'We take pride in delivering high-quality work on every job.' },
    { title: 'Competitive Pricing', desc: 'Fair, transparent pricing with no hidden costs. Free quotes always.' },
    { title: 'Professional Service', desc: 'Our experienced team ensures every job is done to the highest standard.' },
    { title: 'Wide Coverage', desc: `We serve ${r.town} and surrounding counties across Ireland.` },
    { title: 'Customer Satisfaction', desc: "We're not happy until you're happy. Our reputation is built on happy customers." },
  ];

  const aboutParagraphs = r.aboutText.split(/\.\s+/).filter(Boolean);
  const p1 = aboutParagraphs.slice(0, Math.ceil(aboutParagraphs.length / 2)).join('. ') + '.';
  const p2 = aboutParagraphs.slice(Math.ceil(aboutParagraphs.length / 2)).join('. ') + (aboutParagraphs.length > 1 ? '.' : '');

  return `import { CheckCircle2 } from "lucide-react";
import CTASection from "@/components/CTASection";

const About = () => {
  return (
    <>
      <section className="bg-primary text-primary-foreground py-20">
        <div className="container">
          <h1 className="text-4xl md:text-5xl font-bold mb-4">
            About <span className="text-accent">${r.businessName}</span>
          </h1>
          <p className="text-lg opacity-80 max-w-2xl">
            Professional ${r.trade} service you can depend on.
          </p>
        </div>
      </section>

      <section className="py-20">
        <div className="container max-w-3xl">
          <h2 className="text-2xl md:text-3xl font-bold mb-6">Who We Are</h2>
          <p className="text-muted-foreground leading-relaxed mb-6">
            ${p1}
          </p>
          <p className="text-muted-foreground leading-relaxed mb-14">
            ${p2 || 'We bring the same level of care and professionalism to every project.'}
          </p>

          <h2 className="text-2xl md:text-3xl font-bold mb-8">What Sets Us Apart</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-12">
            {${JSON.stringify(items)}.map((item) => (
              <div key={item.title} className="flex items-start gap-3 p-4 rounded-xl border border-border bg-card">
                <CheckCircle2 className="h-5 w-5 text-accent shrink-0 mt-0.5" />
                <div>
                  <h3 className="font-semibold text-sm">{item.title}</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <CTASection />
    </>
  );
};

export default About;
`;
}

async function generateContactPage(system, ctx, r) {
  const serviceOptions = (r.services || []).map(toText).filter(Boolean);
  const selectOptions = serviceOptions.length > 0
    ? serviceOptions.map((s) => `              <option value="${s}">${s}</option>`).join('\n')
    : `              <option value="General Enquiry">General Enquiry</option>`;

  return `import { useState } from "react";
import { Phone, Mail, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";

const Contact = () => {
  const { toast } = useToast();
  const [formData, setFormData] = useState({
    name: "",
    phone: "",
    location: "",
    projectType: "",
    message: "",
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const waPhone = "${r.phoneWhatsapp}";
    const firstName = "${(r.fullName || r.businessName).split(' ')[0]}";
    const text = \`Hi \${firstName}, I'm looking for a quote.\\n\\n*Name:* \${formData.name}\\n*Phone:* \${formData.phone}\\n*Location:* \${formData.location}\\n*Type of Project:* \${formData.projectType}\\n*Message:* \${formData.message}\`;
    window.open(\`https://wa.me/\${waPhone}?text=\${encodeURIComponent(text)}\`, "_blank");
    toast({ title: "Opening WhatsApp", description: "Complete sending your message in WhatsApp." });
    setFormData({ name: "", phone: "", location: "", projectType: "", message: "" });
  };

  return (
    <>
      <section className="bg-primary text-primary-foreground py-20">
        <div className="container">
          <h1 className="text-4xl md:text-5xl font-bold mb-4">
            Contact <span className="text-accent">${r.businessName}</span>
          </h1>
          <p className="text-lg opacity-80 max-w-2xl">
            Get a free, no-obligation quote today.
          </p>
        </div>
      </section>

      <section className="py-20">
        <div className="container">
          <div className="grid md:grid-cols-2 gap-16">

            {/* Contact info */}
            <div>
              <h2 className="text-2xl font-bold mb-8">Get in Touch</h2>
              <div className="space-y-5 mb-10">
                <a href="tel:${r.phoneRaw}" className="flex items-center gap-4 group">
                  <div className="w-12 h-12 rounded-xl bg-accent/10 flex items-center justify-center group-hover:bg-accent transition-colors">
                    <Phone className="h-5 w-5 text-accent group-hover:text-accent-foreground transition-colors" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground uppercase tracking-wide font-medium">Phone</p>
                    <p className="font-semibold">${r.phoneDisplay}</p>
                  </div>
                </a>
                <a href="mailto:${r.email}" className="flex items-center gap-4 group">
                  <div className="w-12 h-12 rounded-xl bg-accent/10 flex items-center justify-center group-hover:bg-accent transition-colors">
                    <Mail className="h-5 w-5 text-accent group-hover:text-accent-foreground transition-colors" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground uppercase tracking-wide font-medium">Email</p>
                    <p className="font-semibold">${r.email}</p>
                  </div>
                </a>
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-xl bg-accent/10 flex items-center justify-center">
                    <MapPin className="h-5 w-5 text-accent" />
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground uppercase tracking-wide font-medium">Location</p>
                    <p className="font-semibold">${r.town}, Ireland</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Form */}
            <div>
              <h2 className="text-2xl font-bold mb-8">Get a Free Quote</h2>
              <form onSubmit={handleSubmit} className="space-y-5">
                <div>
                  <label className="text-sm font-medium mb-1.5 block">Name <span className="text-destructive">*</span></label>
                  <Input required value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} placeholder="Your full name" />
                </div>
                <div>
                  <label className="text-sm font-medium mb-1.5 block">Phone <span className="text-destructive">*</span></label>
                  <Input required value={formData.phone} onChange={(e) => setFormData({ ...formData, phone: e.target.value })} placeholder="Your phone number" />
                </div>
                <div>
                  <label className="text-sm font-medium mb-1.5 block">Location</label>
                  <Input value={formData.location} onChange={(e) => setFormData({ ...formData, location: e.target.value })} placeholder="Your town or county" />
                </div>
                <div>
                  <label className="text-sm font-medium mb-1.5 block">Type of Project</label>
                  <select
                    value={formData.projectType}
                    onChange={(e) => setFormData({ ...formData, projectType: e.target.value })}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
                  >
                    <option value="">Select...</option>
${selectOptions}
                  </select>
                </div>
                <div>
                  <label className="text-sm font-medium mb-1.5 block">Message</label>
                  <Textarea value={formData.message} onChange={(e) => setFormData({ ...formData, message: e.target.value })} placeholder="Tell us about your project..." rows={5} />
                </div>
                <Button type="submit" className="w-full bg-accent text-accent-foreground hover:opacity-90 font-bold py-3 h-auto rounded-lg">
                  Get a Free Quote
                </Button>
              </form>
            </div>

          </div>
        </div>
      </section>
    </>
  );
};

export default Contact;
`;
}

async function generateProjectPlaceholders(r) {
  const areas = (r.areaCoverageAreas || [r.town]).slice(0, 6);
  const raw = await callClaude('', `You are generating portfolio project entries for a trades business website.

Business: ${r.businessName}
Trade: ${r.trade}
Location: ${r.town}, Ireland
Service areas: ${areas.join(', ')}
Services: ${(r.services || []).map(toText).join(', ')}

Generate exactly 3 realistic completed project entries this business would actually have done.
Each project should be different — vary the type of work and the county location.

Return ONLY a valid JSON array, no markdown, no code fences:
[
  {
    "id": "kebab-case-project-id",
    "title": "Short title e.g. 'New Build Site Prep, Co. Longford'",
    "description": "2 sentences describing what was done and the result. Professional and specific.",
    "category": "one-word category relevant to their trade",
    "imageKeyword": "single lowercase keyword for finding a relevant stock photo e.g. 'groundwork' 'driveway' 'concrete' 'roofing' 'plumbing'"
  }
]`);

  try {
    const stripped = raw.replace(/^```[a-z]*\n?/i, '').replace(/\n?```$/i, '').trim();
    const parsed = JSON.parse(stripped);
    return parsed.map((p) => ({
      ...p,
      coverImage: `https://images.unsplash.com/${lookupPhotoId(p.imageKeyword)}?w=800&q=80&auto=format&fit=crop`,
      images: [`https://images.unsplash.com/${lookupPhotoId(p.imageKeyword)}?w=800&q=80&auto=format&fit=crop`],
    }));
  } catch {
    return (r.services || []).slice(0, 3).map((s, i) => ({
      id: `project-${i + 1}`,
      title: `${toText(s)}, Co. ${areas[i] || r.town}`,
      description: `Professional ${r.trade.toLowerCase()} work completed to the highest standard across ${r.town} and surrounding areas.`,
      category: r.trade,
      imageKeyword: r.trade.toLowerCase(),
      coverImage: getServiceImage(s),
      images: [getServiceImage(s)],
    }));
  }
}

function buildProjectsTs(hasPhotos, clientSlug, r, placeholders) {
  if (!hasPhotos) {
    return `export interface Project {
  id: string;
  title: string;
  description: string;
  category: string;
  coverImage: string;
  images: string[];
}

export const projects: Project[] = ${JSON.stringify(placeholders, null, 2)};
export const categories: string[] = [...new Set(projects.map((p) => p.category))];
`;
  }
  return `// Use Vite's import.meta.glob to dynamically import all project images
const allImages = import.meta.glob<{ default: string }>(
  '/src/assets/${clientSlug}/**/*.{jpg,jpeg,png}',
  { eager: true }
);

const folderMeta: Record<string, { title: string; category: string }> = {};

export interface Project {
  id: string;
  title: string;
  category: string;
  coverImage: string;
  images: string[];
}

function buildProjects(): Project[] {
  const folderMap: Record<string, string[]> = {};
  for (const [path, mod] of Object.entries(allImages)) {
    const parts = path.split('/');
    const folderIndex = parts.indexOf('${clientSlug}') + 1;
    if (folderIndex > 0 && folderIndex < parts.length) {
      const folder = parts[folderIndex];
      if (!folderMap[folder]) folderMap[folder] = [];
      folderMap[folder].push(mod.default);
    }
  }
  return Object.entries(folderMap).map(([folder, images]) => {
    const meta = folderMeta[folder] || {
      title: folder.replace(/-/g, ' ').replace(/\\b\\w/g, (c) => c.toUpperCase()),
      category: 'Work',
    };
    return { id: folder.toLowerCase(), title: meta.title, category: meta.category, coverImage: images[0], images };
  });
}

export const projects = buildProjects();
export const categories = [...new Set(projects.map((p) => p.category))];
`;
}

function buildRecentWork(r, placeholders) {
  const recentProjects = placeholders.map((p) => ({
    id: p.id,
    title: p.title,
    description: p.description,
    image: p.coverImage,
  }));

  return `import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { ArrowRight } from "lucide-react";

const recentProjects = ${JSON.stringify(recentProjects, null, 2)};

const RecentWork = () => (
  <section className="py-24 section-alt">
    <div className="container">
      <div className="text-center mb-14">
        <h2 className="text-3xl md:text-4xl font-bold mb-4">Recent Work</h2>
        <p className="text-muted-foreground max-w-2xl mx-auto">
          A sample of recent ${r.trade.toLowerCase()} projects completed across ${r.town} and surrounding areas.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 mb-10">
        {recentProjects.map((project) => (
          <Link key={project.id} to="/projects" className="group block rounded-xl overflow-hidden border border-border bg-card hover:shadow-lg hover:border-accent/20 transition-all duration-300">
            <div className="aspect-[4/3] overflow-hidden">
              <img
                src={project.image}
                alt={project.title}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
            </div>
            <div className="p-5">
              <h3 className="font-bold text-base mb-1">{project.title}</h3>
              <p className="text-sm text-muted-foreground leading-relaxed line-clamp-2">{project.description}</p>
            </div>
          </Link>
        ))}
      </div>

      <div className="text-center">
        <Button asChild variant="outline" className="px-6">
          <Link to="/projects" className="flex items-center gap-2">
            View All Projects <ArrowRight className="h-4 w-4" />
          </Link>
        </Button>
      </div>
    </div>
  </section>
);

export default RecentWork;`;
}

function buildProjectsPage(r, placeholders) {
  const projectsJson = JSON.stringify(placeholders, null, 2);
  return `import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import CTASection from "@/components/CTASection";

interface Project {
  id: string;
  title: string;
  description: string;
  category: string;
  coverImage: string;
  images: string[];
}

const projects: Project[] = ${projectsJson};
const allCategories = [...new Set(projects.map((p) => p.category))];

const Projects = () => {
  const [active, setActive] = useState<string>("All");
  const filtered = active === "All" ? projects : projects.filter((p) => p.category === active);

  return (
    <>
      <section className="bg-primary text-primary-foreground py-20">
        <div className="container">
          <h1 className="text-4xl md:text-5xl font-bold mb-4">
            Our <span className="text-accent">Projects</span>
          </h1>
          <p className="text-lg opacity-80 max-w-2xl">
            A selection of ${r.trade.toLowerCase()} work completed across ${r.town} and surrounding areas.
          </p>
        </div>
      </section>

      <section className="py-20">
        <div className="container">
          {allCategories.length > 1 && (
            <div className="flex flex-wrap gap-2 mb-10">
              {["All", ...allCategories].map((cat) => (
                <button
                  key={cat}
                  onClick={() => setActive(cat)}
                  className={\`px-4 py-2 rounded-full text-sm font-medium border transition-colors \${
                    active === cat
                      ? "bg-accent text-accent-foreground border-accent"
                      : "border-border hover:border-accent/40 hover:text-accent"
                  }\`}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filtered.map((project) => (
              <div key={project.id} className="group rounded-xl overflow-hidden border border-border bg-card hover:shadow-lg hover:border-accent/20 transition-all duration-300">
                <div className="aspect-[4/3] overflow-hidden">
                  <img
                    src={project.coverImage}
                    alt={project.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                </div>
                <div className="p-6">
                  <Badge className="mb-3 bg-accent/10 text-accent hover:bg-accent/20 border-0 text-xs font-semibold">
                    {project.category}
                  </Badge>
                  <h3 className="font-bold text-lg mb-2">{project.title}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">{project.description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <CTASection />
    </>
  );
};

export default Projects;
`;
}

function buildIndexTsx() {
  return `import HeroSection from "@/components/HeroSection";
import ServicesGrid from "@/components/ServicesGrid";
import TAMSSection from "@/components/TAMSSection";
import WhyChooseUs from "@/components/WhyChooseUs";
import RecentWork from "@/components/RecentWork";
import TestimonialsSection from "@/components/TestimonialsSection";
import FAQSection from "@/components/FAQSection";
import AreasSection from "@/components/AreasSection";
import CTASection from "@/components/CTASection";

const Index = () => {
  return (
    <>
      <HeroSection />
      <ServicesGrid />
      <TAMSSection />
      <WhyChooseUs />
      <RecentWork />
      <TestimonialsSection />
      <FAQSection />
      <AreasSection />
      <CTASection />
    </>
  );
};

export default Index;
`;
}

// ─── Upload all files to GitHub ──────────────────────────────────────────────

async function uploadRepoFiles(repoName, workDir, r) {
  log(`Pushing ${getAllFiles(workDir).length} files to GitHub via git...`);

  const pushDir = path.join(os.tmpdir(), `tradesman-push-${Date.now()}`);
  fs.mkdirSync(pushDir, { recursive: true });

  const token = process.env.GITHUB_TOKEN;
  const remoteUrl = `https://x:${token}@github.com/${OWNER}/${repoName}.git`;

  // Init a fresh local repo and wire up the remote
  execSync('git init', { cwd: pushDir, stdio: 'pipe' });
  execSync('git checkout -b main', { cwd: pushDir, stdio: 'pipe' });
  execSync(`git remote add origin ${remoteUrl}`, { cwd: pushDir, stdio: 'pipe' });
  execSync('git config user.email "automation@tradesman.ie"', { cwd: pushDir, stdio: 'pipe' });
  execSync('git config user.name "Tradesman Automation"', { cwd: pushDir, stdio: 'pipe' });

  // Copy all built files into the local repo
  copyDirSync(workDir, pushDir);

  // Commit and force-push (force handles the case where the repo already has commits)
  execSync('git add -A', { cwd: pushDir, stdio: 'pipe' });
  execSync(`git commit -m "Initial site build for ${r.businessName}"`, { cwd: pushDir, stdio: 'pipe' });
  execSync('git push -u origin main --force', { cwd: pushDir, stdio: 'inherit' });

  fs.rmSync(pushDir, { recursive: true, force: true });
  log('Push complete.');
}

function getAllFiles(dir, files = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '.git') continue;
      getAllFiles(fullPath, files);
    } else {
      files.push(fullPath);
    }
  }
  return files;
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function run() {
  const timer = startTimer('Site Builder Agent');
  log(`Building site for row ${ROW}`);

  let client;
  try {
    client = await getClientRow(ROW);
  } catch (err) {
    await logError('read-sheets', err);
    process.exit(1);
  }

  let research;
  try {
    research = JSON.parse(client.researchJson);
  } catch {
    await logError('parse-research', new Error('Research JSON is missing or invalid. Run research_agent first.'));
    process.exit(1);
  }

  const r = research;
  r.fullName = client.fullName;
  r.email = client.email;
  r.phoneDisplay = client.phone;
  r.phoneRaw = client.phone.replace(/\s/g, '');
  r.phoneWhatsapp = r.phoneRaw.startsWith('0') ? '353' + r.phoneRaw.slice(1) : r.phoneRaw;
  r.businessName = client.businessName;
  // Use client.trade if set in sheet; otherwise use trade inferred by research agent
  r.trade = client.trade || r.trade || '';
  r.town = client.town;

  const repoName = `${r.clientSlug}-website`;
  const hasPhotos = !!client.facebookUrl.trim();
  const hasLogo = !!client.logoUrl.trim();

  // Sanitise fields that may contain stray whitespace/newlines from sheet cells
  r.businessName = r.businessName.replace(/[\r\n]+/g, ' ').trim();
  r.trade = (r.trade || '').replace(/[\r\n]+/g, ' ').trim();
  r.town = (r.town || '').replace(/[\r\n]+/g, ' ').trim();

  // Apply high-quality fallback colour scheme (branding agent overrides this if a logo exists)
  const scheme = pickColorScheme(r.trade);
  r.suggestedPrimaryColor = scheme.primary;
  r.accentColor = scheme.accent;
  r.backgroundColor = scheme.background;
  log(`Color scheme: primary=${scheme.primary} accent=${scheme.accent}`);

  log(`Repo: ${repoName} | Photos: ${hasPhotos} | Logo: ${hasLogo}`);

  // Step 1 — Create GitHub repo
  log('Creating GitHub repo...');
  const repo = await createRepo(repoName, `${r.businessName} — ${r.trade} in ${r.town}`);
  await updateGithubRepo(ROW, repo.html_url);

  // Step 2 — Prepare working directory
  const workDir = path.join(os.tmpdir(), `tradesman-build-${Date.now()}`);
  log(`Working directory: ${workDir}`);
  copyDirSync(TEMPLATE_DIR, workDir);

  // Step 3 — Generate all customised content via Claude
  log('Generating customised content...');
  const [components, projectPlaceholders] = await Promise.all([
    generateComponents(r, hasPhotos, hasLogo),
    generateProjectPlaceholders(r), // always generate; photo_agent overwrites later
  ]);

  // Step 4 — Write all customised files
  log('Writing customised files...');

  // Download hero image — service keywords take priority over trade name
  await downloadHeroImage(r.trade, r.services, workDir);

  writeFile(workDir, 'index.html', buildIndexHtml(r, repoName));
  writeFile(workDir, 'vite.config.ts', buildViteConfig(repoName));
  writeFile(workDir, 'src/index.css', buildCss(r));
  writeFile(workDir, 'src/pages/Index.tsx', buildIndexTsx());
  writeFile(workDir, 'src/data/projects.ts', buildProjectsTs(false, r.clientSlug, r, projectPlaceholders));
  writeFile(workDir, 'src/components/RecentWork.tsx', buildRecentWork(r, projectPlaceholders));
  writeFile(workDir, 'public/404.html', build404Html(repoName));
  writeFile(workDir, '.github/workflows/deploy.yml', buildGithubActionsWorkflow());

  writeFile(workDir, 'src/App.tsx', buildAppTsx(r));
  writeFile(workDir, 'src/components/StickyCallBar.tsx', buildStickyCallBar(r));
  writeFile(workDir, 'public/sitemap.xml', buildSitemapXml(repoName));
  writeFile(workDir, 'public/robots.txt', buildRobotsTxt(repoName));

  writeFile(workDir, 'src/components/Header.tsx', components.header);
  writeFile(workDir, 'src/components/HeroSection.tsx', components.hero);
  writeFile(workDir, 'src/components/ServicesGrid.tsx', components.servicesGrid);
  writeFile(workDir, 'src/components/WhyChooseUs.tsx', components.whyChoose);
  writeFile(workDir, 'src/components/AreasSection.tsx', components.areas);
  writeFile(workDir, 'src/components/CTASection.tsx', components.cta);
  writeFile(workDir, 'src/components/Footer.tsx', components.footer);
  writeFile(workDir, 'src/components/TAMSSection.tsx', components.tams);
  writeFile(workDir, 'src/components/TestimonialsSection.tsx', components.testimonials);
  writeFile(workDir, 'src/components/FAQSection.tsx', components.faq);
  writeFile(workDir, 'src/pages/About.tsx', components.about);
  writeFile(workDir, 'src/pages/Contact.tsx', components.contact);
  writeFile(workDir, 'src/pages/Services.tsx', components.servicesPage);
  writeFile(workDir, 'src/pages/Projects.tsx', buildProjectsPage(r, projectPlaceholders));

  // Remove paedarholohan assets directory from working copy (already excluded in copyDirSync)
  // No-op: copyDirSync already skips it

  // Step 5 — Upload all files to GitHub
  await uploadRepoFiles(repoName, workDir, r);

  // Step 6 — Enable GitHub Pages
  log('Enabling GitHub Pages...');
  await enablePages(repoName);

  // Step 7 — Poll for deployment
  const liveUrl = await pollDeployment(repoName);

  // Step 8 — Update Sheets
  await updateLiveUrl(ROW, liveUrl);
  const finalStatus = (hasPhotos || hasLogo) ? 'building' : 'preview_ready';
  await updateStatus(ROW, finalStatus);

  // Cleanup
  fs.rmSync(workDir, { recursive: true, force: true });

  timer.end();
  log(`Site built: ${liveUrl}`);
  log(`Status: ${finalStatus}`);
  log(`GitHub repo: ${repo.html_url}`);
}

run().catch(async (err) => {
  await logError('site-builder-agent', err);
  process.exit(1);
});
