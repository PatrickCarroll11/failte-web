/**
 * Research Agent — Session 1
 * Usage: node agents/research_agent.js --row=2
 *
 * Reads client data from Google Sheets, calls OpenAI GPT-4o to generate
 * all website content, and writes the JSON result back to column M.
 */

import OpenAI from 'openai';
import dotenv from 'dotenv';
import { getClientRow, updateStatus, updateResearchJson, updateNotes } from '../utils/sheets.js';
import { log, logError, startTimer, setRow } from '../utils/logger.js';

dotenv.config();

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const ROW = parseInt(process.argv.find((a) => a.startsWith('--row='))?.split('=')[1] || '0');
if (!ROW) { console.error('Usage: node agents/research_agent.js --row=2'); process.exit(1); }

setRow(ROW);

async function run() {
  const timer = startTimer('Research Agent');
  log(`Starting research for row ${ROW}`);

  let client;
  try {
    client = await getClientRow(ROW);
  } catch (err) {
    await logError('read-sheets', err);
    process.exit(1);
  }

  log(`Client: ${client.businessName} | ${client.trade} | ${client.town}`);

  await updateStatus(ROW, 'building');

  const systemPrompt = `You are a business research assistant specialising in trades businesses in Ireland and the UK.
Given a tradesman's details, return a JSON object with everything needed to build their website.
Return ONLY valid JSON — no markdown, no code fences, no commentary.

{
  "heroHeadline": "punchy 6-10 word headline for their homepage hero",
  "heroSubheadline": "one sentence expanding on the headline",
  "businessDescription": "2-3 sentences about what they do and where",
  "tagline": "short punchy phrase for the header top bar (under 60 chars)",
  "services": [
    { "name": "Service name", "description": "One sentence description" },
    { "name": "Service name", "description": "One sentence description" },
    { "name": "Service name", "description": "One sentence description" },
    { "name": "Service name", "description": "One sentence description" },
    { "name": "Service name", "description": "One sentence description" },
    { "name": "Service name", "description": "One sentence description" }
  ],
  "serviceDetails": [
    {
      "title": "Service name",
      "seo": "SEO phrase like 'Emergency Plumber Dublin'",
      "description": "2-3 sentences about this service",
      "features": ["Feature 1", "Feature 2", "Feature 3", "Feature 4", "Feature 5"]
    }
  ],
  "aboutText": "3-4 sentences for the about page Who We Are section. Warm, trustworthy tone.",
  "whyChooseReasons": [
    "Reason 1", "Reason 2", "Reason 3", "Reason 4",
    "Reason 5", "Reason 6", "Reason 7", "Reason 8"
  ],
  "whyChooseParagraph": "2 sentences about their quality and experience",
  "localArea": "Comma-separated list of 12-15 county names they serve",
  "areaCoverageAreas": ["County1", "County2", "County3", "County4", "County5", "County6", "County7", "County8", "County9", "County10", "County11", "County12"],
  "ctaHeadline": "CTA headline e.g. 'Need a Plumber in Dublin?'",
  "ctaDescription": "1-2 sentences of urgency/offer text",
  "footerDescription": "Short 1-2 sentence footer tagline about the business",
  "testimonials": [
    { "text": "Testimonial text", "author": "Customer, Co. Meath" },
    { "text": "Testimonial text", "author": "Customer, Co. Kildare" },
    { "text": "Testimonial text", "author": "Customer, Co. Westmeath" }
  ],
  "aboutItems": [
    { "title": "Quality Materials", "desc": "One sentence" },
    { "title": "Competitive Pricing", "desc": "One sentence" },
    { "title": "Professional Team", "desc": "One sentence" },
    { "title": "Wide Coverage", "desc": "One sentence" },
    { "title": "Customer Satisfaction", "desc": "One sentence" }
  ],
  "phoneDisplay": "formatted phone e.g. 085 236 6267",
  "phoneRaw": "digits only no spaces e.g. 0852366267",
  "phoneWhatsapp": "international format no + e.g. 353852366267",
  "ctaText": "Get a Free Quote",
  "metaTitle": "SEO page title under 60 characters",
  "metaDescription": "SEO meta description under 155 characters",
  "trade": "inferred trade/service type e.g. 'Plumbing & Heating', 'Roofing & Construction', 'Electrical', 'Landscaping'",
  "suggestedPrimaryColor": "#hexcode — choose based on trade, NOT green unless steel sheds",
  "suggestedSecondaryColor": "#hexcode that complements primary",
  "tradeIcon": "most fitting single lucide-react icon name for this trade (e.g. Droplets, Zap, Hammer, Home)",
  "tradeCertSection": {
    "headline": "Headline for the trade trust/cert section (replaces TAMS section)",
    "body": "2 sentences about their qualifications, insurance, or certification",
    "badges": ["Badge 1", "Badge 2", "Badge 3"],
    "ctaText": "CTA button text e.g. 'Ask About Our Services'"
  }
}

Rules:
- Write in a warm, professional, trustworthy tone
- Never make up specific claims (years in business, number of jobs, awards)
- Focus on the local area and trade
- suggestedPrimaryColor: pick a colour appropriate for the trade:
  * Plumber: #1a6fa8 (blue) | Electrician: #d97706 (amber) | Builder: #78350f (brown)
  * Roofer: #334155 (slate) | Painter: #7c3aed (violet) | Landscaper: #16a34a (green)
  * Gas: #0f766e (teal) | Carpenter: #92400e (wood) | Steel Sheds: #22a25b (green)
  * Use the client's actual logo colours if a logo URL is provided
- serviceDetails must have exactly 6 items matching the 6 services
- areaCoverageAreas must have exactly 12 county names`;

  const userMessage = `
Client Name: ${client.fullName}
Business Name: ${client.businessName}
Trade: ${client.trade}
Town/City: ${client.town}
Phone: ${client.phone}
Email: ${client.email}
Facebook: ${client.facebookUrl || 'none'}
Logo URL: ${client.logoUrl || 'none'}
`;

  log('Calling OpenAI GPT-4o...');
  let research;
  try {
    const completion = await openai.chat.completions.create({
      model: 'gpt-4o',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userMessage },
      ],
      temperature: 0.7,
      response_format: { type: 'json_object' },
    });

    const raw = completion.choices[0].message.content;
    research = JSON.parse(raw);
  } catch (err) {
    await logError('openai-call', err);
    await updateStatus(ROW, 'error');
    process.exit(1);
  }

  // Override phone fields with actual client data (don't trust AI for these)
  const phoneRaw = client.phone.replace(/\s/g, '');
  const phoneIntl = phoneRaw.startsWith('0') ? '353' + phoneRaw.slice(1) : phoneRaw;
  research.phoneDisplay = client.phone;
  research.phoneRaw = phoneRaw;
  research.phoneWhatsapp = phoneIntl;
  research.email = client.email;
  research.businessName = client.businessName.replace(/[\r\n]+/g, ' ').trim();
  // Use client.trade if set in sheet; otherwise keep GPT-4o's inference from business name
  research.trade = (client.trade || research.trade || '').replace(/[\r\n]+/g, ' ').trim();
  research.town = (client.town || '').replace(/[\r\n]+/g, ' ').trim();
  research.clientSlug = research.businessName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  try {
    await updateResearchJson(ROW, research);
    log(`Research written to column T`);
  } catch (err) {
    await logError('write-sheets', err);
    process.exit(1);
  }

  timer.end();
  log(`Research complete for ${client.businessName}`);
  log(`Primary colour: ${research.suggestedPrimaryColor}`);
  log(`Services: ${research.services.map((s) => s.name).join(', ')}`);
}

run().catch(async (err) => {
  await logError('research-agent', err);
  process.exit(1);
});
