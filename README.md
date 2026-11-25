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
