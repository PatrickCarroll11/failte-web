---
name: apply-branding
description: Applies a client's logo and extracted colour scheme to their website. Use when a client has a logo to apply.
type: skill
---

# Apply Branding Skill

## 1. Colour Extraction via Claude API

Send the logo image to Claude with this exact prompt:
```
Analyse this logo and return ONLY a JSON object with no markdown, no explanation:
{
  "primaryHex": "#hexcode",
  "secondaryHex": "#hexcode",
  "accentHex": "#hexcode",
  "textOnPrimary": "#ffffff or #000000 depending on which has better contrast",
  "isDark": true/false
}
Rules:
- primaryHex: the dominant brand colour — used for buttons and headings
- secondaryHex: complementary colour — used for accents and hover states
- accentHex: a third colour if present, otherwise same as secondary
- textOnPrimary: choose whichever gives WCAG AA contrast (≥4.5:1) against primaryHex
- isDark: true if the primary colour is dark (lightness < 50%)
- Never invent colours not present in the logo
- Maximum 3 distinct colours
```

## 2. Convert Hex → HSL

All CSS variables use HSL space values WITHOUT the `hsl()` wrapper.

```js
function hexToHsl(hex) {
  const r=parseInt(hex.slice(1,3),16)/255, g=parseInt(hex.slice(3,5),16)/255, b=parseInt(hex.slice(5,7),16)/255;
  const max=Math.max(r,g,b),min=Math.min(r,g,b); let h=0,s=0; const l=(max+min)/2;
  if(max!==min){const d=max-min;s=l>0.5?d/(2-max-min):d/(max+min);
    switch(max){case r:h=((g-b)/d+(g<b?6:0))/6;break;case g:h=((b-r)/d+2)/6;break;case b:h=((r-g)/d+4)/6;}}
  return `${Math.round(h*360)} ${Math.round(s*100)}% ${Math.round(l*100)}%`;
}
```

## 3. Update `src/index.css`

Replace these variables in `:root` block:
```css
--primary: {primaryHsl};
--primary-foreground: 0 0% 100%;   /* or 0 0% 10% if textOnPrimary is dark */
--accent: {primaryHsl};
--accent-foreground: 0 0% 100%;
--ring: {primaryHsl};
--brand-green: {primaryHsl};       /* keep the variable name, just update the value */
--brand-green-light: {H} {S/2}% 93%;  /* very light tint — low saturation, high lightness */
--hero-overlay: linear-gradient(135deg, hsla({H}, {S}%, {L}%, 0.85), hsla(150, 10%, 15%, 0.9));
--section-alt: {H} {S/3}% 97%;
--sidebar-primary: {primaryHsl};
--sidebar-primary-foreground: 0 0% 100%;
--sidebar-ring: {primaryHsl};
```

Also update the `.hero-gradient` utility class to match `--hero-overlay`.

NEVER hardcode colours anywhere other than these CSS variables.

## 4. Logo Placement

- Background-removed logo is saved as `src/assets/logo.png`
- `src/components/Header.tsx` already imports from `@/assets/logo.png` — no import change needed
- Logo `<img>` already has `className="h-12 w-auto"` — do not change
- On mobile the header scales correctly — no additional changes needed

## 5. Background Removal (remove.bg API)

```
POST https://api.remove.bg/v1.0/removebg
Headers: X-Api-Key: {REMOVEBG_API_KEY}
Body (form-data): image_url={logoUrl}, size=auto
```

Response is a PNG binary. Save as `src/assets/logo.png` in the repo, overwriting the placeholder.

If the logo is already a PNG with transparent background, skip the remove.bg call.

## 6. Quality Checks Before Pushing

- [ ] Primary colour appears on: top bar background, CTA section background, active nav links, buttons, service card icons on hover
- [ ] Header top bar text is readable against new primary colour
- [ ] Navigation links are visible against white header background
- [ ] Buttons: white text on primary background — check contrast
- [ ] Logo is crisp and not distorted
- [ ] `--brand-green-light` is visibly lighter than primary (use as icon bg tint)
- [ ] Hero gradient uses the new primary colour
- [ ] Footer dark background (foreground colour) is unchanged — only accent colours change

## 7. Dark Logo Handling

If the logo has a dark background and was not background-removed correctly:
- Attempt remove.bg first
- If result looks wrong: use the original logo with `bg-white p-1 rounded` classes on the `<img>` tag

## 8. After Applying

Push changes, enable GitHub Pages if not already done, poll for deployment.
Update Google Sheets status to `"preview_ready"` in column I.
