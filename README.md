# Olio admin console

The live console (olio-admin-console.netlify.app) was uploaded to Netlify by hand, so its source isn't in this repo yet.
Add the console's folder here (index.html, config.js, posters.*, finance.*, fonts/) so changes can go through pull requests.

## Seniors' hub tab

`seniors-hub/seniors-tab.js` is a drop-in tab for tracking the Senior's Hub (olio-seniors.netlify.app).

```html
<div id="seniors-hub"></div>
<script src="seniors-hub/seniors-tab.js"></script>
<script>OlioSeniorsTab.mount(document.getElementById("seniors-hub"), supabaseClient)</script>
```

It shows the funnel (started, reached day 3, finished, agreed to share, road drafted, gone quiet), each senior's answers, voice notes and Wizard reflections,
a team-only box with full name, email and proof, and actions to set status, mark proof checked, and draft a road (first name only, only with consent).
Every read goes through `admin_hub_*` Supabase functions that check `is_admin()`.

## Control room (`control-room/`)

One page to push content into the app without an update (Phase 1 of the 2 Dec build plan):
Home cards, Deadline Radar, flashcard decks, Wizard notes, and AI settings per job.

- Open `control-room/index.html` from any static host. Sign in with an Olio Google account that is in `public.admins`.
- Everything is a row in `public.catalog_items` (or `public.ai_settings`). Row Level Security with `is_admin()` decides who can write; every change is kept in `catalog_item_versions`.
- Each kind's fields are listed once in `KINDS` in `control-room.js`; the forms are drawn from that, so a new kind of content is a new entry there.
- `config.js` holds only the Supabase URL and the publishable key (public by design). Never put a secret key here.
- Also mountable as a tab: `import { mount } from "./control-room/control-room.js"; mount(element, supabaseClient)`.
