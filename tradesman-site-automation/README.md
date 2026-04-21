# Tradesman Site Automation

Automated website builder for tradesmen clients. Given a row in Google Sheets, this system researches the business, clones a React template, customises every component, deploys to GitHub Pages, and writes the live URL back to Sheets.

**Stack:** Node.js + Claude AI + OpenAI GPT-4o + GitHub Pages + Google Sheets

---

## One-Time Setup

### 1. Clone this project and install dependencies
```bash
git clone <this-repo>
cd tradesman-site-automation
npm install
pip install -r requirements.txt
```

### 2. Clone the template
```bash
node scripts/setup_template.js
```
This clones `https://github.com/PatrickCarroll11/peadarholohan` into `../_template/`

### 3. Configure credentials
```bash
cp .env.example .env
```
Edit `.env` and fill in every value.

### 4. Google Sheets service account
- Go to Google Cloud Console → Create a Service Account
- Download the JSON key → save as `./service-account.json`
- Share your Google Spreadsheet with the service account email

### 5. Google Sheets structure
Your spreadsheet must have these columns in order:

| A | B | C | D | E | F | G | H | I | J | K | L | M |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Full Name | Business Name | Trade | Town | Phone | Email | Facebook URL | Logo URL | Status | GitHub Repo | Live URL | Notes | Research JSON |

---

## Automatic Mode — Sheets Watcher

The simplest way to run the system. Add a new client row to Sheets with Status = `new` and the watcher picks it up automatically.

```bash
node watch_sheets.js
```

This polls Google Sheets every 60 seconds. When it finds any row where column I = `new`, it immediately triggers the full pipeline for that row and marks it `building` so it won't re-trigger.

**To add a new client:** Fill in columns A–H in Sheets, set column I to `new`, and leave it — the watcher does the rest.

---

## Manual Mode — Run Pipeline Directly

```bash
node scripts/run_full_pipeline.js --row=2
```

Runs all 4 agents in sequence for the client in row 2.

---

## Running Agents Individually

```bash
# Session 1: Research
node agents/research_agent.js --row=2

# Session 2: Build site
node agents/site_builder_agent.js --row=2

# Session 3A: Facebook photos (optional)
uvicorn api.photo_processor:app --port 8001  # terminal 1
node agents/photo_agent.js --row=2           # terminal 2

# Session 3B: Logo branding (optional)
node agents/branding_agent.js --row=2
```

---

## Test with a Dummy Client

```bash
node scripts/test_pipeline.js
```

Inserts a dummy "Smith Plumbing, Dublin" row and runs the full pipeline end to end.

---

## How Sites Are Built

1. **Research Agent** reads the Sheets row, calls GPT-4o to generate all website content (headline, services, about text, colours, etc.)
2. **Site Builder Agent** clones the template, customises every React component using Claude, pushes to a new GitHub repo, and enables GitHub Pages
3. **GitHub Actions** builds the Vite app automatically on every push and deploys `dist/` to the `gh-pages` branch
4. **Photo Agent** (optional) scrapes Facebook via Apify, organises photos into folders, uploads to the repo
5. **Branding Agent** (optional) extracts colours from the logo via Claude vision, removes background via remove.bg, and updates the site's CSS

---

## Colour System

Colours are controlled entirely by CSS variables in `src/index.css`:
- `--primary` — main brand colour (buttons, header bar, CTA section)
- `--brand-green` — must match `--primary` exactly
- `--brand-green-light` — very light tint (~93% lightness) for icon backgrounds

If a logo is provided: colours are extracted from it by Claude.
If no logo: trade-appropriate colours are chosen by GPT-4o (blue for plumbers, amber for electricians, slate for roofers, etc.).
All values are in HSL space format: `138 58% 42%` (no `hsl()` wrapper).

---

## File Structure

```
tradesman-site-automation/
├── .env                             # Your credentials (never commit)
├── .env.example                     # Template — copy to .env
├── package.json
├── requirements.txt
├── watch_sheets.js                  # Polls Sheets every 60s, auto-triggers pipeline
│
├── .claude/skills/
│   ├── build-tradesman-site/SKILL.md  # Full template analysis + build rules
│   ├── inject-photos/SKILL.md         # Photo injection rules
│   └── apply-branding/SKILL.md        # Branding rules
│
├── agents/
│   ├── research_agent.js            # GPT-4o business research
│   ├── site_builder_agent.js        # Clone + customise + deploy
│   ├── photo_agent.js               # Apify Facebook scrape + inject
│   └── branding_agent.js            # Logo colours + background removal
│
├── api/
│   └── photo_processor.py           # FastAPI: download + organise + upload photos
│
├── scripts/
│   ├── run_full_pipeline.js         # Master orchestrator
│   ├── setup_template.js            # One-time: clone template
│   └── test_pipeline.js             # Test with dummy client
│
└── utils/
    ├── sheets.js                    # Google Sheets read/write
    ├── github.js                    # GitHub API helpers
    └── logger.js                    # Logging utilities
```

---

## Troubleshooting

| Problem | Fix |
|---|---|
| `Research JSON missing` | Run `research_agent.js` first |
| `GitHub Pages not deploying` | Check GitHub Actions tab in the repo — build may have failed |
| `Colours look wrong` | Verify hex → HSL conversion; check `--brand-green` matches `--primary` |
| `Contact form goes to wrong WhatsApp` | Verify `phoneWhatsapp` field (format: `353851234567`) |
| `Site shows 404 on refresh` | Ensure `public/404.html` exists in the repo |
| `Watcher not picking up new rows` | Confirm column I value is exactly `new` (lowercase) and the service account has Sheets access |
| `Apify fails` | Check APIFY_API_TOKEN and actor ID; some Facebook pages restrict scraping |
| `remove.bg fails` | Check REMOVEBG_API_KEY and credit balance |
