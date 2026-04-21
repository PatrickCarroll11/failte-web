---
name: inject-photos
description: Adds a Projects page to a tradesman website using Facebook photos organised into folders. Use when a client has Facebook photos to display.
type: skill
---

# Inject Photos Skill

When building a Projects page from Facebook photos:

## Photo Organisation

Photos are downloaded from Apify and organised into folders under `src/assets/{clientSlug}/`.
Each folder represents one project. The folder name becomes the project title.

Folder naming convention (set by photo_processor.py):
- If the Facebook post has text: first 5 words, lowercased, hyphens (e.g. `new-kitchen-fitted-dublin-2024`)
- If no post text: `{month}-{year}-project` (e.g. `jan-2024-project`)

## Updating `src/data/projects.ts`

After photos are uploaded, update the glob pattern and folderMeta:

```ts
const allImages = import.meta.glob<{ default: string }>(
  '/src/assets/{clientSlug}/**/*.{jpg,jpeg,png}',
  { eager: true }
);

const folderMeta: Record<string, { title: string; category: string }> = {
  // Populated by photo agent with actual folder names
  "folder-name-1": { title: "Formatted Title", category: "Work" },
  "folder-name-2": { title: "Formatted Title", category: "Work" },
};
```

Title formatting: convert hyphens to spaces, apply title case.
Category: use trade-appropriate category (e.g. "Plumbing Work", "Electrical", "Extensions").

## Project Card Layout Rules

1. Match the EXACT style of the existing site — same fonts, colours, border-radius, shadow
2. Each project folder becomes one `ProjectCard` with:
   - Folder name (formatted) as the title
   - First image in the folder as the thumbnail
   - Remaining images accessible via lightbox (already implemented in `ImageLightbox.tsx`)
3. Display in a responsive grid: 3 columns desktop, 2 tablet, 1 mobile (matches `RecentWork.tsx`)
4. Hover effect: `hover:shadow-lg hover:border-primary/30 transition-all duration-300` (matches existing cards)
5. All images must use `loading="lazy"` attribute

## Navigation

Add `"Projects"` to `src/components/Header.tsx` navLinks array — insert between "Services" and "About":
```ts
{ to: "/projects", label: "Projects" },
```

(It is already in the template navLinks array — just ensure it stays.)

## Image Error Handling

Never show broken image placeholders. The `ProjectCard.tsx` component handles this.
If an image fails to load, the card thumbnail falls back to a grey placeholder.

## Performance

- Use `loading="lazy"` on all images in the projects grid
- The lightbox (`ImageLightbox.tsx`) is already implemented — do not rewrite it
- Ensure the `projects.ts` glob uses `{ eager: true }` so Vite bundles correctly

## RecentWork Section

After injecting photos, ensure `<RecentWork />` is present in `src/pages/Index.tsx`.
The `RecentWork` component already pulls from `projects` data — no changes needed there.
It shows the first 6 projects automatically.
