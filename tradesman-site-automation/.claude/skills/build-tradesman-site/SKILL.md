---
name: build-tradesman-site
description: Complete guide for cloning the Peadar Holohan template and customising it for a new tradesman client. Use this every time a site is built.
type: skill
---

# Build Tradesman Site Skill

## Template Overview

The template is a React 18 + TypeScript + Vite + Tailwind CSS + shadcn/ui application.
Source: https://github.com/PatrickCarroll11/peadarholohan
Local copy: `../_template/` (relative to this project root)

### Stack
- React 18 + TypeScript
- Vite (build tool)
- Tailwind CSS v3 (utility classes)
- shadcn/ui (component library, CSS variables based)
- react-router-dom v6 (client-side routing)
- Fonts: Montserrat (headings) + Open Sans (body) from Google Fonts

---

## File Structure & Content Map

Every piece of dynamic content and where it lives:

### `index.html` (root)
| Field | Location |
|---|---|
| Page title | `<title>` tag (line 7) |
| Meta description | `<meta name="description">` (line 8) |
| OG title | `<meta property="og:title">` |
| OG description | `<meta property="og:description">` |
| Twitter title | `<meta name="twitter:title">` |
| Twitter description | `<meta name="twitter:description">` |

Remove the Lovable OG/Twitter image meta tags. Replace with a clean generic one or remove entirely.

### `src/index.css` — COLOUR SYSTEM
All colours are CSS custom properties in `:root`. This is the ONLY place colours are defined.

Key variables to change per client:
```css
--primary: {H} {S}% {L}%;           /* main brand colour — buttons, headings, top bar, CTA bg */
--primary-foreground: 0 0% 100%;    /* text ON primary (keep white unless primary is very light) */
--brand-green: {H} {S}% {L}%;       /* MUST match --primary exactly */
--brand-green-light: {H} {S}% {L}%; /* very light tint ~92% lightness, used for icon bg */
--hero-overlay: linear-gradient(135deg, hsla({H}, {S}%, {L}%, 0.85), hsla(150, 10%, 15%, 0.9));
--section-alt: {H} {S%/2}% 97%;    /* very subtle tinted background for alternating sections */
```

Also update the `.hero-gradient` utility class at the bottom of the file to match `--hero-overlay`.

**IMPORTANT — colour format:** All CSS variables use HSL space values WITHOUT `hsl()` wrapper.
Example: `--primary: 138 58% 42%;` (not `--primary: hsl(138, 58%, 42%);`)

Convert hex → HSL using this formula in JavaScript:
```js
function hexToHsl(hex) {
  const r = parseInt(hex.slice(1,3),16)/255, g = parseInt(hex.slice(3,5),16)/255, b = parseInt(hex.slice(5,7),16)/255;
  const max=Math.max(r,g,b), min=Math.min(r,g,b); let h,s; const l=(max+min)/2;
  if(max===min){h=s=0;}else{const d=max-min;s=l>0.5?d/(2-max-min):d/(max+min);
    switch(max){case r:h=((g-b)/d+(g<b?6:0))/6;break;case g:h=((b-r)/d+2)/6;break;case b:h=((r-g)/d+4)/6;break;}}
  return `${Math.round(h*360)} ${Math.round(s*100)}% ${Math.round(l*100)}%`;
}
function lightenHsl(hsl, targetL=92) { const [h,s]=hsl.split(' '); return `${h} ${s} ${targetL}%`; }
```

### `src/components/Header.tsx`
| Field | Line reference | Replacement |
|---|---|---|
| Top bar text | `<span>Quality Steel Sheds...` | Short tagline for the trade |
| Phone (top bar link) | `href="tel:0852366267"` | `href="tel:{phoneRaw}"` |
| Phone (top bar display) | `085 236 6267` | formatted phone |
| Logo alt text | `alt="Pédar Holohan Steel Sheds"` | client business name |
| Phone (desktop button) | `href="tel:0852366267"` | `href="tel:{phoneRaw}"` |
| Phone (mobile button) | `Call 085 236 6267` | `Call {phone}` |

`phoneRaw` = phone digits only, no spaces (e.g. `0851234567`)

### `src/components/HeroSection.tsx`
| Field | Replacement |
|---|---|
| `<h1>` content | `research.heroHeadline` — split across 2 lines with `<br />` at natural break |
| `<p>` subheadline | `research.heroSubheadline` |
| Call button phone | `href="tel:{phoneRaw}"` and display `Call {phone}` |

The hero background image is `src/assets/hero-shed.jpg`. Replace with a trade-appropriate image if available, or keep the shed image for shed clients.

### `src/components/ServicesGrid.tsx`
The `services` array contains 6 items, each with `{ icon, title, description }`.

Replace entirely with 6 trade-appropriate services from `research.services`.
Map each service to an appropriate Lucide icon:
- Plumbing: `Droplets, Wrench, ShowerHead, Flame, Zap, Home`
- Electrical: `Zap, Plug, Lightbulb, Shield, Building2, Wrench`
- Building/Construction: `Building2, Hammer, Home, Layers, HardHat, Wrench`
- Roofing: `Home, Umbrella, Shield, Wrench, Building2, HardHat`
- Painting: `Paintbrush, Home, Building2, Palette, Layers, Star`
- Steel Sheds: `Home, Warehouse, Tractor, Car, Building2, Wrench` (keep as is)

The description paragraph under "Our Services" heading: replace with trade-specific one liner.

### `src/components/WhyChooseUs.tsx`
| Field | Replacement |
|---|---|
| h2 `"Why Choose Pédar Holohan..."` | `"Why Choose {businessName}?"` |
| Paragraph text (2 sentences) | Trade-appropriate description of their quality/experience |
| `reasons` array (8 items) | 8 trade-specific selling points |
| Quote box h3 | Keep `"Get Your Free Quote Today"` |
| Quote box bullets (3) | 3 trade-specific assurances |

### `src/components/AreasSection.tsx`
| Field | Replacement |
|---|---|
| `areas` array | 12 county names from `research.localArea` — expand to fill the grid |
| Description paragraph | `"We cover {trade} work across {localArea}. Contact us if your area isn't listed."` |

### `src/components/CTASection.tsx`
| Field | Replacement |
|---|---|
| h2 `"Need a Steel Shed?"` | Trade-appropriate CTA (e.g. `"Need a Plumber in {town}?"`) |
| Description paragraph | Short urgency text |
| Phone links (×2) | `{phoneRaw}` / `{phone}` |
| Email link | `{email}` |

### `src/components/Footer.tsx`
| Field | Replacement |
|---|---|
| Brand h4 | `{businessName}` |
| Brand paragraph | Short footer description of their trade |
| Phone link + display | `{phoneRaw}` / `{phone}` |
| Email link + display | `{email}` |
| Location `<span>` | `{town}, Ireland` |
| Copyright name | `{businessName}` |

### `src/components/TAMSSection.tsx` — TRADE-SPECIFIC TRUST SECTION
This section is SPECIFIC to Peadar's steel shed / agricultural business. For every other trade, REPLACE THE ENTIRE COMPONENT with a trade-appropriate trust/accreditation section. Keep the component name `TAMSSection` to avoid changing imports.

Trade replacements:
- **Plumbers**: "RGI Registered & Fully Insured" — highlight gas/plumbing registration, 24hr call-outs
- **Electricians**: "RECI / ECSSA Registered" — electrical safety certs, fully insured  
- **Builders**: "Fully Insured Construction" — public liability, planning support, structural warranty
- **Roofers**: "10-Year Guarantee" — written guarantee, fully insured, free survey
- **Painters / Decorators**: "Free Colour Consultation" — trade paints, interior/exterior, fully insured
- **Steel Sheds**: KEEP original TAMSSection as-is

### `src/components/TestimonialsSection.tsx`
Replace `testimonials` array with 3 generic but trade-appropriate testimonials.
Author format: `"Customer, Co. {county}"` — use counties from the client's coverage area.

### `src/pages/About.tsx`
| Field | Replacement |
|---|---|
| Page header subheadline | `"{businessName} — {short tagline}"` |
| "Who We Are" paragraphs (×2) | `research.aboutText` split into 2 paragraphs |
| "What Sets Us Apart" items (5) | Trade-appropriate: Quality, Pricing, Professional, Coverage, Satisfaction |

### `src/pages/Contact.tsx`
| Field | Replacement |
|---|---|
| WhatsApp number | `353{phoneRaw without leading 0}` (international format, no +) |
| WhatsApp greeting text | `"Hi {firstName}, I'm looking for a quote."` |
| Form "Type of Shed" field | Rename to `"Service Required"` for non-shed trades |
| Form "County" field label | Keep as-is |
| Page header subheadline | `"Get in touch for a free, no-obligation quote."` |
| Phone display link | `{phoneRaw}` / `{phone}` |
| Email display link | `{email}` |
| Location | `{town}, Ireland` |

### `src/pages/Services.tsx`
Replace `serviceDetails` array entirely with 6 detailed service objects from research.
Each item needs: `{ icon, title, seo, description, features[] }`.
`seo` = SEO-friendly string like `"Emergency Plumber Dublin"` or `"Electrician Kildare"`.

### `src/data/projects.ts`
The glob pattern on line 2: `/src/assets/paedarholohan/**/*.{jpg,jpeg,png}`

- **If client has Facebook photos**: change `paedarholohan` → `{clientSlug}` and populate `folderMeta` with actual folder names from the photo agent
- **If client has NO photos**: replace entire file with an empty projects array:
  ```ts
  export const projects: Project[] = [];
  export const categories: string[] = [];
  export interface Project { id: string; title: string; category: string; coverImage: string; images: string[]; }
  ```
  AND remove `<RecentWork />` and `<TAMSSection />` project card part from pages.

### `src/pages/Index.tsx`
This imports and renders sections in order:
1. HeroSection
2. ServicesGrid
3. TAMSSection (trade-specific trust section)
4. WhyChooseUs
5. RecentWork (REMOVE if no photos)
6. TestimonialsSection
7. AreasSection
8. CTASection

If the client has no photos: remove `RecentWork` import and JSX tag.

### `src/assets/`
- `logo.png` — replace with client logo (background-removed, from branding agent) OR keep placeholder
- `hero-shed.jpg` — keep for shed clients; for other trades use a suitable stock image

### `vite.config.ts`
Remove `lovable-tagger` import and plugin usage. Add `base` for GitHub Pages:
```ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  base: "/{repo-name}/",  // e.g. "/smith-plumbing-website/"
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
```

### GitHub Actions Deploy Workflow
Create `.github/workflows/deploy.yml`:
```yaml
name: Deploy to GitHub Pages
on:
  push:
    branches: [main]
permissions:
  contents: write
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'
      - run: npm install
      - run: npm run build
      - uses: peaceiris/actions-gh-pages@v3
        with:
          github_token: ${{ secrets.GITHUB_TOKEN }}
          publish_dir: ./dist
```

### React Router + GitHub Pages (404 fix)
Create `public/404.html` with this content to handle client-side routing:
```html
<!DOCTYPE html>
<html>
<head>
<script>
  var l = window.location;
  l.replace(l.protocol + '//' + l.hostname + (l.port ? ':' + l.port : '') +
    l.pathname.split('/').slice(0, 1 + 1).join('/') + '/?/' +
    l.pathname.slice(1).split('/').slice(1).join('/').replace(/&/g, '~and~') +
    (l.search ? '&' + l.search.slice(1).replace(/&/g, '~and~') : '') + l.hash);
</script>
</head>
<body></body>
</html>
```

And add this script to `index.html` `<head>` (before `</head>`):
```html
<script type="text/javascript">
  (function(l) {
    if (l.search[1] === '/' ) {
      var decoded = l.search.slice(1).split('&').map(function(s) { return s.replace(/~and~/g, '&') }).join('?');
      window.history.replaceState(null, null, l.pathname.slice(0, -1) + decoded + l.hash);
    }
  }(window.location))
</script>
```

---

## Trade-Specific Colour Guidelines

When no logo is provided, pick a colour scheme tailored to the trade:

| Trade | Primary Colour | Rationale |
|---|---|---|
| Plumber | `#1a6fa8` (mid blue) | Water, trust, professionalism |
| Electrician | `#d97706` (amber) | Electricity, energy, warmth |
| Builder | `#78350f` (earthy brown) | Earth, materials, solidity |
| Roofer | `#334155` (slate) | Slates, roofing, reliability |
| Painter | `#7c3aed` (violet) | Colour, creativity, freshness |
| Carpenter | `#92400e` (wood brown) | Timber, craft, natural |
| Gas Engineer | `#0f766e` (teal) | Safety, precision, calm |
| Tiler | `#475569` (cool grey) | Tiles, clean, precise |
| Landscaper | `#16a34a` (grass green) | Nature, growth, outdoors |
| Steel Sheds | `#22a25b` (green) | Original — keep as is |

Always convert to HSL before writing to `index.css`.
Ensure WCAG AA contrast: text on primary must have ratio ≥ 4.5:1.

---

## Quality Checklist (verify before pushing)

- [ ] Business name appears correctly in: header logo alt, header top bar, footer, about page, why choose us h2, contact WhatsApp message, copyright line
- [ ] Phone number is correct in: header top bar (×2), hero CTA button, CTA section (×2), footer, contact page
- [ ] Email is correct in: CTA section, footer, contact page
- [ ] All 6 services have unique titles and descriptions
- [ ] Hero headline is punchy and reads well on mobile (max 60 chars)
- [ ] Colours: primary used consistently for buttons, top bar, active nav links
- [ ] `--brand-green` matches `--primary` exactly
- [ ] `--brand-green-light` is a very light version (lightness ~92%)
- [ ] `vite.config.ts` has correct `base` URL for the GitHub repo name
- [ ] `index.html` has correct title and meta description
- [ ] GitHub Actions deploy workflow exists at `.github/workflows/deploy.yml`
- [ ] `public/404.html` exists for React Router support
- [ ] WhatsApp number in `Contact.tsx` uses international format: `353XXXXXXXXX`
- [ ] Trade-specific section (TAMSSection) is appropriate for the trade
- [ ] If no photos: `RecentWork` removed from Index.tsx, projects.ts is emptied
- [ ] Site loads without errors (no broken imports, no missing assets)
