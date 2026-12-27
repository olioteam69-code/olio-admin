/* Olio control room (Phase 1 of the 2 Dec build plan).
   One page to push content into the app without an update: Home cards, Deadline Radar, flashcard decks,
   Wizard notes, and the AI settings per job. Everything is a row in public.catalog_items (or public.ai_settings, or
   public.app_config for the Plus price and the Wizard's time and questions);
   each kind's fields are described once in KINDS below, and the forms are drawn from that, so a new kind of content
   is a new entry here, not a new page.
   Security: every write is checked by Row Level Security with public.is_admin(). Every change is kept in
   catalog_item_versions (who, when, the whole row).
   v2 (2 Dec): search and a status filter on every list, tick several to publish / unpublish / archive together,
   "Add many" (one per line) for Home cards, Radar deadlines and Wizard notes, Duplicate for quick variations,
   daily AI limits per job, and a Free and Plus tab.
   Usage: mount(element, supabaseClient). Works alone (index.html) or as a tab inside the console. */
import { compileArenaScript } from "./arena-script.js";

const STAGES = [["university", "In university"], ["final_year", "Final year"], ["graduated", "Just graduated"], ["working", "Working, want a change"]];
const FIELDS = [["business", "Business"], ["engineering", "Engineering"], ["science", "Science"], ["medicine", "Medicine"], ["arts", "Arts and humanities"], ["other", "Other"]];
const GOALS = [["first_job", "First job"], ["internship", "Internship"], ["study_abroad", "Study abroad"], ["govt_job", "Government job (BCS)"], ["start_something", "Start something"], ["better_grades", "Better grades"], ["not_sure", "Not sure yet"]];

// Each kind: its label, a one-line help, and its own payload fields (common fields are added to every form).
// Field types: text, textarea, url, select, lines (one item per line, parts split by " | ").
const KINDS = {
  home_card: {
    label: "Home cards", one: "Home card",
    help: "Shown in \"For you\" on Home, up to 3 a day, highest priority first.",
    bulk: {
      help: "One per line:  title | type | text | button (optional) | button link (optional). Type is one of: senior_wrote, partner_wrote, showcase, news, opportunity.",
      parse: (b) => {
        const [title, type, body, cta, url] = b;
        if (!title || !type || !body) return "needs title, type and text";
        if (!["senior_wrote", "partner_wrote", "showcase", "news", "opportunity"].includes(type.toLowerCase())) return `unknown type "${type}"`;
        if (url && !/^https:\/\/|^\//.test(url)) return "the link must start with https:// (or / for a page in the app)";
        return { title, payload: { card_type: type.toLowerCase(), body, cta_label: cta || "", cta_url: url || "" } };
      },
    },
    fields: [
      { key: "card_type", label: "Card type", type: "select", options: [["senior_wrote", "Senior wrote"], ["partner_wrote", "Partner wrote"], ["showcase", "Showcase"], ["news", "News"], ["opportunity", "Opportunity"]], required: true },
      { key: "body", label: "Text (English)", type: "textarea", required: true, max: 220 },
      { key: "body_bn", label: "Text (Bangla)", type: "textarea", max: 260 },
      { key: "cta_label", label: "Button (English)", type: "text", max: 24 },
      { key: "cta_label_bn", label: "Button (Bangla)", type: "text", max: 30 },
      { key: "cta_url", label: "Button link", type: "url" },
      { key: "image_url", label: "Picture link (optional)", type: "url" },
    ],
  },
  radar: {
    label: "Deadline Radar", one: "Radar deadline",
    help: "Shown on the Radar with a countdown. Reminders go 7, 3 and 1 days before. Hides itself after the deadline.",
    needsDeadline: true,
    bulk: {
      help: "One per line:  title | organised by | type | deadline (YYYY-MM-DD) | apply link | why it matters (optional). Type is one of: competition, ambassadorship, scholarship, internship, job, event.",
      parse: (b) => {
        const [title, organizer, type, date, link, note] = b;
        if (!title || !organizer || !type || !date || !link) return "needs title, organiser, type, deadline and link";
        if (!["competition", "ambassadorship", "scholarship", "internship", "job", "event"].includes(type.toLowerCase())) return `unknown type "${type}"`;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return `deadline "${date}" is not YYYY-MM-DD`;
        if (!/^https:\/\//.test(link)) return "the link must start with https://";
        return { title, payload: { radar_type: type.toLowerCase(), organizer, link, note: note || "", add_step: "no" }, deadline_at: new Date(date + "T23:59:00+06:00").toISOString() };
      },
    },
    fields: [
      { key: "radar_type", label: "Type", type: "select", options: [["competition", "Competition"], ["ambassadorship", "Campus ambassadorship"], ["scholarship", "Scholarship"], ["internship", "Internship"], ["job", "Job"], ["event", "Event"]], required: true },
      { key: "organizer", label: "Organised by", type: "text", required: true, max: 80 },
      { key: "link", label: "Apply link", type: "url", required: true },
      { key: "note", label: "One line on why it matters (English)", type: "text", max: 140 },
      { key: "note_bn", label: "One line (Bangla)", type: "text", max: 160 },
      { key: "add_step", label: "Also add an \"Apply by\" step to matching roads", type: "select", options: [["no", "No"], ["yes", "Yes"]] },
    ],
  },
  flashcards: {
    label: "Flashcards", one: "Flashcard deck",
    help: "Cards come back on a spacing schedule in the Wizard's recall, and sit inside matching Learn steps.",
    fields: [
      { key: "cards", label: "Cards: one per line, as  front | back | why (why is optional)", type: "lines", parts: ["front", "back", "why"], required: true, minItems: 3, maxItems: 60 },
      { key: "cards_bn", label: "Bangla cards (optional, same order)", type: "lines", parts: ["front", "back", "why"] },
    ],
  },
  road_template: {
    label: "Road templates", one: "Road template",
    help: "A ready road. When a student's answers fit (set the Goal under Who sees it), Olio builds their road from this at once instead of asking the AI; the AI still writes each step's content when it opens. Blanks: {field}, {university}, {goal}.",
    fields: [
      { key: "steps", label: "Steps: one per line, as  kind | title | done when | link | task | checks | deck or senior's note", type: "lines", parts: ["kind", "title", "done_when", "link", "task", "checks", "extra"], need: ["kind", "title", "done_when"], kinds: ["do", "learn", "compare", "perform", "lesson", "flashcards", "speak", "proof"], required: true, minItems: 3, maxItems: 12,
        help: "Only the first three are needed; leave the rest empty (keep the | between). learn + a flashcard deck's title: a quiz from its cards, passed to move on. compare + what a senior did at this step: the student writes what they'd copy or skip. perform + an Arena scenario's title: a practice run that must be passed. task + 2 or more checks (separated by ;): graded against your checks. Otherwise the AI writes the step when it opens. App 1.4.0 and later also: lesson + the text in the last part (\" // \" starts a new paragraph; the link can be a picture, a YouTube video or a page). flashcards + a deck's title in the last part: cards to turn over. speak + what to say as the task, and the words they must use as checks: the phone listens. proof + the real task as the task, and what a checker looks for as checks: the student sends a note, link or file, and it is checked in the Proof tab. Example:  compare | How Rafi prepared | Reflection written | | | | I practised 10 answers out loud with a friend." },
      { key: "steps_bn", label: "Bangla steps (optional, same order):  title | done when | task", type: "lines", parts: ["title", "done_when", "task"], need: ["title"] },
      { key: "puzzles", label: "Puzzles (optional, app 1.4.0 and later): one per line, as  step number | order, match, gap or pick | question | ...", type: "lines", parts: ["step", "type", "question", "x", "y", "z"], need: ["step", "type", "question", "x"],
        help: "At least 3 lines per step; that step becomes a puzzle the phone checks. order | question | the words in the right order, separated by ;   match | question | left = right; left = right; left = right   gap | question | a sentence with ___ | the words to pick from, separated by ; | the right word   pick | question | the choices, separated by ; | the right choice. Example:  3 | gap | Fill the gap | Profit is income minus ___. | costs; assets | costs" },
      { key: "puzzles_bn", label: "Bangla puzzles (optional, same format)", type: "lines", parts: ["step", "type", "question", "x", "y", "z"], need: ["step", "type", "question", "x"] },
      { key: "minutes", label: "Time a day it expects", type: "select", options: [["20", "About 20 minutes"], ["45", "About 45 minutes"], ["90", "About 90 minutes"]] },
      { key: "days", label: "Days it usually takes (optional)", type: "text", max: 4 },
    ],
  },
  arena: {
    label: "Arena", one: "Arena scenario",
    help: "A practice run of the real thing (an interview, a client call, a day as a PM). Two styles. Answer cards (Arena v2, new app only): a week of short calls written below as a script; no AI, every line is yours. Typed chat: the AI plays the other person and scores the student against your checks. Put this scenario's title as the last part of a perform step in a road template; finishing it opens the next step.",
    fields: [
      { key: "format", label: "Style", type: "select", options: [["scenes", "Answer cards, no AI (Arena v2)"], ["chat", "Typed chat, scored by the AI"]] },
      { key: "script", label: "Answer cards script (Arena v2). Words: ROLE, SKILL, WEEK, DAY, INTRO, CALL, TWIST, SAY, CARD, DISCOVERY, MISSION, CLOSE. Parts split by |, Bangla parts optional. CARD 20 | text | text (bn) | reply | reply (bn) | debrief | debrief (bn); on a TWIST, CARD wrong | text | text (bn).", type: "textarea", max: 40000, rows: 18 },
      { key: "role", label: "Typed chat: who the AI plays (for the AI, not shown to students)", type: "textarea", max: 200 },
      { key: "setting", label: "Typed chat: the situation, as the student reads it", type: "textarea", max: 700 },
      { key: "setting_bn", label: "The situation (Bangla)", type: "textarea", max: 800 },
      { key: "goal", label: "Typed chat: the student's goal in this run", type: "textarea", max: 300 },
      { key: "goal_bn", label: "The goal (Bangla)", type: "textarea", max: 360 },
      { key: "opening", label: "The other person's first line (optional)", type: "textarea", max: 300 },
      { key: "opening_bn", label: "First line (Bangla)", type: "textarea", max: 360 },
      { key: "checks", label: "Typed chat: what a good run does, one check per line, 2 to 6", type: "textarea", max: 1000 },
      { key: "turns", label: "Student turns", type: "select", options: [["3", "3"], ["4", "4"], ["5", "5"], ["6", "6"], ["8", "8"]] },
      { key: "pass", label: "Pass mark", type: "select", options: [["60", "60"], ["70", "70"], ["80", "80"]] },
    ],
  },
  notification: {
    label: "Notifications", one: "Notification",
    help: "A push notification to students' phones. Publish it and it goes out at the time you set (checked every 5 minutes), once per student, in their language. After it is sent, editing it does not send it again: duplicate it instead.",
    fields: [
      { key: "body", label: "Text (English)", type: "textarea", required: true, max: 220 },
      { key: "body_bn", label: "Text (Bangla)", type: "textarea", max: 260 },
      { key: "open", label: "Tapping it opens", type: "select", required: true, options: [["/home", "Home"], ["/home/recall", "Recall (flashcards)"], ["/roads", "Roads"], ["/wizard", "The Wizard"], ["/journal", "Journal"], ["/account/journey", "Your journey"], ["/roads/new/0", "Start a road (ready roads list)"]] },
      { key: "send_at", label: "Send at (Dhaka time)", type: "datetime", required: true },
    ],
  },
  wizard_note: {
    label: "Wizard notes", one: "Wizard note",
    help: "Background the Wizard knows when it talks to matching students. Keep it to facts. It stops on its end date.",
    needsEnd: true,
    bulk: {
      help: "One per line:  title | what the Wizard should know | ends (YYYY-MM-DD).",
      parse: (b) => {
        const [title, text, end] = b;
        if (!title || !text || !end) return "needs title, text and end date";
        if (!/^\d{4}-\d{2}-\d{2}$/.test(end)) return `end "${end}" is not YYYY-MM-DD`;
        return { title, payload: { text: text.slice(0, 500) }, ends_on: end };
      },
    },
    fields: [
      { key: "text", label: "What the Wizard should know", type: "textarea", required: true, max: 500 },
    ],
  },
};
const JOBS = [["road", "Build a road"], ["road_step", "Write a step"], ["grade", "Grade an answer"], ["wizard_chat", "Wizard chat"], ["help_start", "Ways to start"], ["arena", "Arena"]];

const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const today = () => new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10); // Dhaka date
const linesToItems = (text, parts) => String(text || "").split("\n").map((l) => l.trim()).filter(Boolean)
  .map((l) => { const bits = l.split("|").map((b) => b.trim()); const o = {}; parts.forEach((p, i) => { if (bits[i]) o[p] = bits[i]; }); return o; });
const itemsToLines = (items, parts) => (Array.isArray(items) ? items : []).map((o) => parts.map((p) => o[p] || "").join(" | ").replace(/( \| )+$/, "")).join("\n");

const css = `
.ocr{font-family:Inter,system-ui,sans-serif;color:#1f2a24;max-width:1080px;margin:0 auto;padding:24px 16px 80px}
.ocr h1,.ocr h2,.ocr h3{font-family:Poppins,Inter,sans-serif;margin:.2em 0 .4em}
.ocr .bar{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px}
.ocr .tabs{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0 16px}
.ocr .tabs button{background:#e8efe6;color:#1f2a24}.ocr .tabs button.on{background:#2f6b4f;color:#fff}
.ocr button{border:0;border-radius:99px;padding:9px 16px;background:#2f6b4f;color:#fff;cursor:pointer;font:600 14px Inter,sans-serif}
.ocr button.ghost{background:#e8efe6;color:#1f2a24}.ocr button.warn{background:#b2613d}
.ocr .card{background:#fff;border:1px solid #e4e9e2;border-radius:16px;padding:16px;margin:10px 0}
.ocr table{width:100%;border-collapse:collapse;font-size:14px}
.ocr th,.ocr td{text-align:left;padding:9px 8px;border-bottom:1px solid #e4e9e2;vertical-align:top}
.ocr .pill{display:inline-block;border-radius:99px;padding:2px 10px;font-size:12px;background:#e8efe6}
.ocr .pill.published{background:#d8ecdf}.ocr .pill.draft{background:#fbefd0}.ocr .pill.archived{background:#eee}
.ocr label{display:block;font-weight:600;font-size:13px;margin:12px 0 4px}
.ocr input,.ocr select,.ocr textarea{width:100%;box-sizing:border-box;border:1px solid #cfd8cc;border-radius:10px;padding:9px 10px;font:14px Inter,sans-serif;background:#fff}
.ocr textarea{min-height:84px}.ocr .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:0 16px}
.ocr .chips{display:flex;gap:6px;flex-wrap:wrap}.ocr .chips label{font-weight:500;margin:0;display:flex;gap:6px;align-items:center;background:#f1f4ef;border-radius:99px;padding:5px 10px}
.ocr .chips input{width:auto}.ocr .help{color:#5b6b61;font-size:13px}.ocr .err{color:#a33b1d;font-weight:600}
.ocr .phone{background:#0e1a13;color:#eef1e8;border-radius:22px;padding:16px;max-width:340px}
.ocr .phone .c{background:#1f2d24;border-radius:16px;padding:12px}`;

export function mount(el, sb) {
  if (!document.getElementById("ocr-css")) { const s = document.createElement("style"); s.id = "ocr-css"; s.textContent = css; document.head.appendChild(s); }
  el.classList.add("ocr");
  let tab = "home_card";
  let admin = false;
  start();

  async function start() {
    el.innerHTML = "<p>Checking your sign-in…</p>";
    const { data: { session } } = await sb.auth.getSession();
    if (!session) {
      el.innerHTML = `<h1>Olio control room</h1><p class="help">Sign in with your Olio Google account.</p><button id="in">Sign in with Google</button>`;
      el.querySelector("#in").onclick = () => sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.href.split("#")[0] } });
      return;
    }
    const { data: ok } = await sb.rpc("is_admin");
    admin = !!ok;
    if (!ok) {
      // Checkers who are not admins (seniors) get the Proof tab only.
      const { data: checker } = await sb.rpc("is_proof_reviewer");
      if (checker) { tab = "proof"; shell(session.user.email, true); return; }
      el.innerHTML = `<h1>Olio control room</h1><p>This account (${esc(session.user.email)}) is not an Olio admin.</p><button class="ghost" id="out">Sign out</button>`;
      el.querySelector("#out").onclick = async () => { await sb.auth.signOut(); start(); };
      return;
    }
    shell(session.user.email);
  }

  function shell(email, checkerOnly = false) {
    const tabs = checkerOnly
      ? `<button data-t="proof">Proof</button>`
      : `${Object.entries(KINDS).map(([k, v]) => `<button data-t="${k}">${esc(v.label)}</button>`).join("")}<button data-t="proof">Proof</button><button data-t="ai">AI settings</button><button data-t="plans">Free and Plus</button><button data-t="brief">Brief</button><button data-t="health">Health</button>`;
    el.innerHTML = `<div class="bar"><h1 style="flex:1">Olio control room</h1><span class="help">${esc(email)}</span><button class="ghost" id="out">Sign out</button></div>
      <div class="tabs">${tabs}</div><div id="body"></div>`;
    el.querySelector("#out").onclick = async () => { await sb.auth.signOut(); start(); };
    el.querySelectorAll(".tabs button").forEach((b) => (b.onclick = () => { tab = b.dataset.t; draw(); }));
    draw();
  }

  function draw() {
    el.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.t === tab));
    if (tab === "ai") return aiSettings();
    if (tab === "plans") return plans();
    if (tab === "health") return health();
    if (tab === "brief") return brief();
    if (tab === "proof") return proof();
    list(tab);
  }

  const body = () => el.querySelector("#body");

  async function list(kind) {
    const K = KINDS[kind];
    body().innerHTML = "<p>Loading…</p>";
    const { data, error } = await sb.from("catalog_items").select("id,title,status,starts_on,ends_on,deadline_at,priority,version,updated_at,audience,tags")
      .eq("kind", kind).neq("status", "archived").order("updated_at", { ascending: false }).limit(500);
    if (error) { body().innerHTML = `<p class="err">Could not load: ${esc(error.message)}</p>`; return; }
    body().innerHTML = `<div class="bar"><h2 style="flex:1">${esc(K.label)}</h2>${K.bulk ? `<button class="ghost" id="many">Add many</button>` : ""}<button id="new">New ${esc(K.one.toLowerCase())}</button></div>
      <p class="help">${esc(K.help)}</p>
      <div class="bar"><input id="q" placeholder="Search titles and tags" style="flex:1;min-width:180px">
        <select id="st" style="max-width:180px"><option value="">Drafts and published</option><option value="draft">Drafts only</option><option value="published">Published only</option></select></div>
      <div class="bar" id="sel" style="display:none"><span class="help" id="seln"></span><button id="pubsel">Publish selected</button><button class="ghost" id="unpubsel">Unpublish selected</button><button class="warn" id="archsel">Archive selected</button></div>
      <div class="card" id="tbl"></div>`;
    const draw = () => {
      const q = body().querySelector("#q").value.trim().toLowerCase(), st = body().querySelector("#st").value;
      const rows = data.filter((r) => (!st || r.status === st) && (!q || (r.title + " " + (r.tags || []).join(" ")).toLowerCase().includes(q)));
      body().querySelector("#tbl").innerHTML = rows.length ? `<table><tr><th><input type="checkbox" id="all" aria-label="Select all"></th><th>Title</th><th>Status</th><th>Dates</th><th>Who sees it</th><th>Version</th><th></th></tr>${rows.map((r) => `<tr><td><input type="checkbox" data-pick="${esc(r.id)}" aria-label="Select"></td><td><b>${esc(r.title)}</b><div class="help">${esc((r.tags || []).join(", "))}</div></td>
      <td><span class="pill ${esc(r.status)}">${esc(r.status)}</span></td>
      <td>${esc(r.starts_on)}${r.ends_on ? " to " + esc(r.ends_on) : ""}${r.deadline_at ? "<div class='help'>deadline " + esc(r.deadline_at.slice(0, 10)) + "</div>" : ""}</td>
      <td>${esc(who(r.audience))}</td><td>v${r.version}</td><td><button class="ghost" data-id="${esc(r.id)}">Open</button></td></tr>`).join("")}</table>` : `<p class='help'>${data.length ? "Nothing matches." : "Nothing here yet."}</p>`;
      const picks = () => [...body().querySelectorAll("input[data-pick]:checked")].map((i) => i.dataset.pick);
      const sync = () => { const n = picks().length; body().querySelector("#sel").style.display = n ? "flex" : "none"; body().querySelector("#seln").textContent = `${n} selected`; };
      body().querySelectorAll("input[data-pick]").forEach((i) => (i.onchange = sync));
      const all = body().querySelector("#all"); if (all) all.onchange = () => { body().querySelectorAll("input[data-pick]").forEach((i) => (i.checked = all.checked)); sync(); };
      const many = async (status, ask) => {
        const ids = picks(); if (!ids.length || !confirm(ask.replace("N", ids.length))) return;
        const { error: e } = await sb.from("catalog_items").update({ status }).in("id", ids);
        if (e) return alert("Could not change them: " + e.message);
        list(kind);
      };
      body().querySelector("#pubsel").onclick = () => many("published", "Publish N items? Students see them on their next open.");
      body().querySelector("#unpubsel").onclick = () => many("draft", "Unpublish N items?");
      body().querySelector("#archsel").onclick = () => many("archived", "Archive N items? Students stop seeing them; they stay in the history.");
      sync();
      body().querySelectorAll("button[data-id]").forEach((b) => (b.onclick = async () => {
        const { data: row, error: e } = await sb.from("catalog_items").select("*").eq("id", b.dataset.id).single();
        if (e) return alert("Could not open: " + e.message);
        form(kind, row);
      }));
    };
    body().querySelector("#q").oninput = draw;
    body().querySelector("#st").onchange = draw;
    body().querySelector("#new").onclick = () => form(kind, null);
    if (K.bulk) body().querySelector("#many").onclick = () => bulk(kind);
    draw();
  }

  // Many items at once, one per line, saved as drafts so they can be checked and published together.
  function bulk(kind) {
    const K = KINDS[kind];
    body().innerHTML = `<div class="bar"><button class="ghost" id="back">Back</button><h2 style="flex:1">Add many: ${esc(K.label.toLowerCase())}</h2></div>
      <div class="card"><p class="help">${esc(K.bulk.help)} They are saved as drafts for everyone; open one to set who sees it, or tick them in the list and publish together.</p>
      <textarea id="lines" style="min-height:220px" placeholder="One per line"></textarea>
      <div class="grid"><div><label for="b_start">Starts</label><input id="b_start" type="date" value="${today()}"></div><div><label for="b_tags">Tags for all (comma separated)</label><input id="b_tags"></div></div>
      <p class="help" id="check"></p><p class="err" id="err"></p><button id="go">Save as drafts</button></div>`;
    const $ = (q) => body().querySelector(q);
    $("#back").onclick = () => list(kind);
    // A push can open one ready road: /roads/ready/<id>. Only app 1.3.4 and later know this page; older apps show an
    // error page, so use it once most students have updated.
    if (kind === "notification") (async () => {
      const { data } = await sb.from("catalog_items").select("id,title").eq("kind", "road_template").eq("status", "published").order("priority", { ascending: false }).limit(60);
      const sel = $("#f_open"); if (!sel || !data || !data.length) return;
      sel.insertAdjacentHTML("beforeend", `<optgroup label="One ready road (only app 1.3.4+; older apps show an error)">${data.map((t) => `<option value="/roads/ready/${esc(t.id)}" ${p.open === "/roads/ready/" + t.id ? "selected" : ""}>${esc(t.title)}</option>`).join("")}</optgroup>`);
    })();
    const parse = () => {
      const out = [], bad = [];
      $("#lines").value.split("\n").map((l) => l.trim()).filter(Boolean).forEach((l, i) => {
        const r = K.bulk.parse(l.split("|").map((x) => x.trim()));
        if (typeof r === "string") bad.push(`Line ${i + 1}: ${r}`); else out.push(r);
      });
      return { out, bad };
    };
    $("#lines").oninput = () => { const { out, bad } = parse(); $("#check").textContent = `${out.length} ready` + (bad.length ? `, ${bad.length} to fix` : ""); $("#err").innerHTML = bad.slice(0, 8).map(esc).join("<br>"); };
    $("#go").onclick = async () => {
      const { out, bad } = parse();
      if (bad.length) { $("#err").innerHTML = bad.slice(0, 8).map(esc).join("<br>"); return; }
      if (!out.length) { $("#err").textContent = "Paste at least one line."; return; }
      if (out.length > 100) { $("#err").textContent = "At most 100 at a time."; return; }
      const tags = $("#b_tags").value.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);
      const rows = out.map((r) => ({ kind, status: "draft", source: "olio", audience: {}, tags, priority: 0, starts_on: $("#b_start").value || today(), ...r }));
      const { error: e } = await sb.from("catalog_items").insert(rows);
      if (e) { $("#err").textContent = "Could not save: " + e.message; return; }
      list(kind);
    };
  }

  function who(a) {
    a = a || {};
    const bits = [...(a.stages || []), ...(a.fields || []), ...(a.goals || [])];
    return bits.length ? bits.join(", ") : "Everyone";
  }

  function chips(name, options, chosen) {
    return `<div class="chips">${options.map(([v, l]) => `<label><input type="checkbox" name="${name}" value="${v}" ${chosen.includes(v) ? "checked" : ""}>${esc(l)}</label>`).join("")}</div>`;
  }

  function fieldHtml(f, val) {
    const id = "f_" + f.key, req = f.required ? " *" : "";
    if (f.type === "textarea") return `<label for="${id}">${esc(f.label)}${req}</label><textarea id="${id}" maxlength="${f.max || 2000}"${f.rows ? ` rows="${f.rows}" style="font-family:ui-monospace,monospace;font-size:12.5px"` : ""}>${esc(val)}</textarea>`;
    if (f.type === "lines") return `<label for="${id}">${esc(f.label)}${req}</label>${f.help ? `<p class="help">${esc(f.help)}</p>` : ""}<textarea id="${id}" style="min-height:160px">${esc(itemsToLines(val, f.parts))}</textarea>`;
    if (f.type === "datetime") return `<label for="${id}">${esc(f.label)}${req}</label><input id="${id}" type="datetime-local" value="${esc(val ? new Date(new Date(val).getTime() + 6 * 3600e3).toISOString().slice(0, 16) : "")}">`;
    if (f.type === "select") return `<label for="${id}">${esc(f.label)}${req}</label><select id="${id}"><option value="">Choose…</option>${f.options.map(([v, l]) => `<option value="${v}" ${val === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
    return `<label for="${id}">${esc(f.label)}${req}</label><input id="${id}" type="${f.type === "url" ? "url" : "text"}" maxlength="${f.max || 500}" value="${esc(val)}">`;
  }

  function form(kind, row, seed) {
    const K = KINDS[kind], r = row || { status: "draft", starts_on: today(), payload: {}, audience: {}, tags: [], priority: 0, source: "olio", ...(seed || {}) };
    const p = r.payload || {}, a = r.audience || {};
    body().innerHTML = `<div class="bar"><button class="ghost" id="back">Back</button><h2 style="flex:1">${row ? "Edit" : "New"} ${esc(K.one.toLowerCase())}</h2>${row ? `<span class="pill ${esc(r.status)}">${esc(r.status)} · v${r.version}</span>` : ""}</div>
      <div class="card"><div class="grid">
        <div><label for="c_title">Title (English) *</label><input id="c_title" maxlength="90" value="${esc(r.title)}"></div>
        <div><label for="c_title_bn">Title (Bangla)</label><input id="c_title_bn" maxlength="110" value="${esc(r.title_bn)}"></div>
      </div>
      ${K.fields.map((f) => fieldHtml(f, p[f.key])).join("")}
      <div class="grid">
        <div><label for="c_source">From</label><select id="c_source">${[["olio", "Olio"], ["partner", "A partner"]].map(([v, l]) => `<option value="${v}" ${r.source === v ? "selected" : ""}>${l}</option>`).join("")}</select></div>
        <div><label for="c_partner">Partner name (if a partner)</label><input id="c_partner" maxlength="80" value="${esc(r.partner_name)}"></div>
      </div></div>
      <div class="card"><h3>Who sees it</h3><p class="help">Leave everything unticked to show it to every student.</p>
        <label>Stage</label>${chips("stages", STAGES, a.stages || [])}
        <label>Field</label>${chips("fields", FIELDS, a.fields || [])}
        <label>Goal</label>${chips("goals", GOALS, a.goals || [])}
        <label for="c_tags">Tags (comma separated, for roads and matching)</label><input id="c_tags" value="${esc((r.tags || []).join(", "))}">
      </div>
      <div class="card"><h3>When</h3><div class="grid">
        <div><label for="c_start">Starts *</label><input id="c_start" type="date" value="${esc(r.starts_on)}"></div>
        <div><label for="c_end">Ends${K.needsEnd ? " *" : ""}</label><input id="c_end" type="date" value="${esc(r.ends_on || "")}"></div>
        ${K.needsDeadline ? `<div><label for="c_deadline">Deadline (Dhaka time) *</label><input id="c_deadline" type="datetime-local" value="${esc(r.deadline_at ? new Date(new Date(r.deadline_at).getTime() + 6 * 3600e3).toISOString().slice(0, 16) : "")}"></div>` : ""}
        <div><label for="c_priority">Priority (higher shows first)</label><input id="c_priority" type="number" value="${esc(r.priority)}"></div>
      </div></div>
      <div class="card" id="preview"></div>
      <p class="err" id="err"></p>
      <div class="bar">
        <button class="ghost" id="save">Save as draft</button>
        <button id="publish">${r.status === "published" ? "Save and keep published" : "Publish"}</button>
        ${row && r.status === "published" ? `<button class="ghost" id="unpub">Unpublish</button>` : ""}
        ${row ? `<button class="ghost" id="dup">Duplicate</button><button class="warn" id="archive">Archive</button><button class="ghost" id="history">History</button>` : ""}
      </div><div id="hist"></div>`;
    const $ = (s) => body().querySelector(s);
    $("#back").onclick = () => list(kind);
    // A variation: the same item as a new draft, to change a few things (another audience, another date).
    if ($("#dup")) $("#dup").onclick = () => { const v = read(); form(kind, null, { ...v, title: v.title + " (copy)", status: "draft", starts_on: today() }); };
    let scriptError = "";
    const read = () => {
      const payload = {};
      for (const f of K.fields) {
        const v = $("#f_" + f.key).value;
        payload[f.key] = f.type === "lines" ? linesToItems(v, f.parts) : f.type === "datetime" ? (v ? new Date(v + ":00+06:00").toISOString() : "") : v.trim();
      }
      const ticked = (n) => [...body().querySelectorAll(`input[name="${n}"]:checked`)].map((i) => i.value);
      const audience = {}; for (const n of ["stages", "fields", "goals"]) { const t = ticked(n); if (t.length) audience[n] = t; }
      const dl = K.needsDeadline ? $("#c_deadline").value : "";
      if (p.sent) Object.assign(payload, { sent: p.sent, sent_at: p.sent_at, sent_count: p.sent_count });
      // Arena v2: the script becomes the scenario the app reads; the script itself is kept to edit later.
      if (kind === "arena" && payload.format === "scenes") { const c = compileArenaScript(payload.script); scriptError = c.error || ""; if (c.payload) Object.assign(payload, c.payload, { script: payload.script, format: "scenes" }); }
      return {
        kind, title: $("#c_title").value.trim(), title_bn: $("#c_title_bn").value.trim() || null,
        source: $("#c_source").value, partner_name: $("#c_partner").value.trim() || null,
        payload, audience, tags: $("#c_tags").value.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean),
        starts_on: $("#c_start").value, ends_on: $("#c_end").value || null,
        deadline_at: dl ? new Date(dl + ":00+06:00").toISOString() : null,
        priority: parseInt($("#c_priority").value || "0", 10) || 0,
      };
    };
    const check = (v) => {
      if (!v.title) return "Add a title.";
      for (const f of K.fields) {
        const x = v.payload[f.key];
        if (f.required && (!x || (Array.isArray(x) && !x.length))) return `Fill in "${f.label}".`;
        if (f.type === "url" && x && !/^https:\/\//.test(x) && !(f.key === "cta_url" && /^\/[a-z]/.test(x))) return `"${f.label}" must start with https:// (a button can also open a page in the app, like /home/recall)`;
        if (f.type === "lines" && Array.isArray(x)) {
          const need = f.need || ["front", "back"];
          const bad = x.findIndex((c) => need.some((k) => !c[k]));
          if (bad >= 0) return f.need ? `Line ${bad + 1} of "${f.label.split(":")[0]}" needs ${need.join(", ")}.` : "Every card needs a front and a back.";
          if (f.kinds) { const k = x.findIndex((c) => !f.kinds.includes(String(c.kind).toLowerCase())); if (k >= 0) return `Line ${k + 1}: the kind must be ${f.kinds.join(", ")}.`; x.forEach((c) => (c.kind = String(c.kind).toLowerCase())); }
          if (x.some((c) => c.link && !/^https:\/\//.test(c.link))) return "Step links must start with https://";
          if (f.kinds) {
            const c = x.findIndex((c) => c.kind === "compare" && !c.extra); if (c >= 0) return `Line ${c + 1}: a compare step needs what the senior did (the last part).`;
            const ls = x.findIndex((c) => c.kind === "lesson" && !c.extra); if (ls >= 0) return `Line ${ls + 1}: a lesson needs its text (the last part).`;
            const fc = x.findIndex((c) => c.kind === "flashcards" && !c.extra); if (fc >= 0) return `Line ${fc + 1}: a flashcards step needs a deck's title (the last part).`;
            const sp = x.findIndex((c) => c.kind === "speak" && !c.task); if (sp >= 0) return `Line ${sp + 1}: a speak step needs what to say (the task part).`;
            const pr = x.findIndex((c) => c.kind === "proof" && !c.task); if (pr >= 0) return `Line ${pr + 1}: a proof step needs the real task (the task part).`;
            const t = x.findIndex((c) => c.kind !== "speak" && c.kind !== "proof" && c.task && (c.checks || "").split(";").filter((y) => y.trim().length > 2).length < 2); if (t >= 0) return `Line ${t + 1}: a task needs at least 2 checks, separated by ;`;
          }
          if (f.minItems && x.length && x.length < f.minItems) return `At least ${f.minItems} lines.`;
          if (f.maxItems && x.length > f.maxItems) return `At most ${f.maxItems} lines; split it into two.`;
        }
      }
      if (kind === "road_template") {
        const n = (v.payload.steps || []).length;
        for (const key of ["puzzles", "puzzles_bn"]) {
          const ps = v.payload[key] || [];
          const semi = (t) => String(t || "").split(";").map((y) => y.trim()).filter(Boolean);
          for (const [i, p] of ps.entries()) {
            const at = `${key === "puzzles" ? "Puzzles" : "Bangla puzzles"}, line ${i + 1}`;
            const st = parseInt(p.step, 10), ty = String(p.type || "").toLowerCase();
            p.type = ty;
            if (!(st >= 1 && st <= n)) return `${at}: the step number must be 1 to ${n}.`;
            if (ty === "order" && (semi(p.x).length < 3 || semi(p.x).length > 9)) return `${at}: put 3 to 9 words in order, separated by ;`;
            else if (ty === "match" && (semi(p.x).filter((y) => y.includes("=")).length < 3 || semi(p.x).length > 5)) return `${at}: write 3 to 5 pairs as left = right, separated by ;`;
            else if (ty === "gap" && (!String(p.x).includes("___") || semi(p.y).length < 2 || !semi(p.y).includes(String(p.z || "").trim()))) return `${at}: a gap needs a sentence with ___, 2 or more words to pick from, and the right word among them.`;
            else if (ty === "pick" && (semi(p.x).length < 2 || !semi(p.x).includes(String(p.y || "").trim()))) return `${at}: a pick needs 2 or more choices and the right one among them.`;
            else if (!["order", "match", "gap", "pick"].includes(ty)) return `${at}: the type must be order, match, gap or pick.`;
          }
          const per = {}; ps.forEach((p) => (per[p.step] = (per[p.step] || 0) + 1));
          const few = Object.entries(per).find(([, c]) => c < 3); if (few) return `Step ${few[0]} has ${few[1]} puzzle line${few[1] === 1 ? "" : "s"}; a puzzle step needs at least 3.`;
        }
      }
      if (kind === "arena" && v.payload.format === "scenes") { if (scriptError) return scriptError; }
      else if (kind === "arena") {
        if (!v.payload.format) return "Choose the style.";
        for (const k of ["role", "setting", "goal"]) if (!v.payload[k]) return `Typed chat needs "${K.fields.find((f) => f.key === k).label}".`;
        const n = String(v.payload.checks || "").split("\n").filter((x) => x.trim().length > 2).length; if (n < 2 || n > 6) return "Write 2 to 6 checks, one per line.";
      }
      if (!v.starts_on) return "Add a start date.";
      if (v.ends_on && v.ends_on < v.starts_on) return "The end date is before the start date.";
      if (K.needsEnd && !v.ends_on) return "Wizard notes need an end date, so old facts stop by themselves.";
      if (K.needsDeadline && !v.deadline_at) return "Add the deadline.";
      if (v.source === "partner" && !v.partner_name) return "Name the partner.";
      return "";
    };
    const preview = () => {
      const v = read();
      const bn = v.title_bn ? `<div class="help" style="color:#a9b8ac">${esc(v.title_bn)}</div>` : "";
      let inner = "";
      if (kind === "home_card") inner = `<div style="font-size:11px;color:#e2c070;font-weight:700">${esc((v.payload.card_type || "").replace("_", " ").toUpperCase())}${v.partner_name ? " · " + esc(v.partner_name) : ""}</div><b>${esc(v.title)}</b>${bn}<p>${esc(v.payload.body)}</p>${v.payload.cta_label ? `<span class="pill">${esc(v.payload.cta_label)}</span>` : ""}`;
      if (kind === "radar") { const d = v.deadline_at ? Math.ceil((new Date(v.deadline_at) - Date.now()) / 864e5) : null; inner = `<div style="font-size:11px;color:#a9b8ac;font-weight:700">DEADLINE RADAR</div><div style="font:700 22px Poppins;color:#e8894f">${d == null ? "?" : d + " days"}</div><b>${esc(v.title)}</b>${bn}<div class="help" style="color:#a9b8ac">${esc(v.payload.organizer)}</div>`; }
      if (kind === "road_template") { const st = v.payload.steps || []; const tag = { do: "DO", learn: "LEARN", compare: "COMPARE", perform: "PERFORM", lesson: "LESSON", flashcards: "CARDS", speak: "SPEAK", proof: "PROOF" }; inner = `<div style="font-size:11px;color:#e2c070;font-weight:700">ROAD</div><b>${esc(v.title)}</b>${bn}<p>${st.length} steps</p>${st.map((c, i) => `<div class="help" style="color:#eef1e8">${i + 1}. <span style="color:#e2c070">${esc(tag[String(c.kind).toLowerCase()] || "?")}</span> ${esc(c.title)}</div>`).join("")}`; }
      if (kind === "arena" && v.payload.format === "scenes") {
        const d = v.payload.days || [];
        inner = scriptError ? `<p style="color:#e8894f">${esc(scriptError)}</p>` : `<div style="font-size:11px;color:#e2c070;font-weight:700">ARENA · ${d.length} DAYS · NO AI</div><b>${esc(v.title)}</b>${bn}${v.payload.role_line ? `<div class="c"><p><span class="pill">Wizard</span> ${esc(v.payload.role_line)}</p></div>` : ""}${d.map((x, i) => `<div class="help" style="color:#eef1e8;margin-top:6px"><b>Day ${i + 1} · ${esc(x.title)}</b></div>${x.calls.map((c) => `<div class="help" style="color:#a9b8ac">${c.twist ? "Twist · " : ""}${esc(c.who)}: ${esc(c.lines[0] || "")} <span style="color:#e2c070">(${c.choices.length} cards)</span></div>`).join("")}${x.discovery_title ? `<div class="help" style="color:#e2c070">Discovery: ${esc(x.discovery_title)}</div>` : ""}`).join("")}`;
      } else if (kind === "arena") { const ch = String(v.payload.checks || "").split("\n").filter((x) => x.trim()); inner = `<div style="font-size:11px;color:#e2c070;font-weight:700">PRACTICE RUN · ${esc(v.payload.turns || 5)} TURNS · PASS ${esc(v.payload.pass || 70)}</div><b>${esc(v.title)}</b>${bn}<p>${esc(v.payload.setting)}</p>${v.payload.opening ? `<div class="c"><p style="color:#a9b8ac">${esc(v.payload.opening)}</p></div>` : ""}<p class="help" style="color:#a9b8ac">${ch.length} checks</p>`; }
      if (kind === "notification") inner = `<div style="font-size:11px;color:#a9b8ac;font-weight:700">OLIO · ${esc(v.payload.send_at ? new Date(new Date(v.payload.send_at).getTime() + 6 * 3600e3).toISOString().slice(0, 16).replace("T", " ") : "time?")}</div><b>${esc(v.title)}</b>${bn}<p>${esc(v.payload.body)}</p>${p.sent ? `<span class="pill">Sent to ${esc(p.sent_count ?? 0)} students</span>` : ""}`;
      if (kind === "flashcards") { const c = v.payload.cards || []; inner = `<b>${esc(v.title)}</b>${bn}<p>${c.length} cards</p>${c[0] ? `<div class="c"><b>${esc(c[0].front)}</b><p style="color:#a9b8ac">${esc(c[0].back)}</p></div>` : ""}`; }
      if (kind === "wizard_note") inner = `<b>The Wizard will know:</b><p>${esc(v.payload.text)}</p><div class="help" style="color:#a9b8ac">For: ${esc(who(v.audience))} · until ${esc(v.ends_on || "?")}</div>`;
      $("#preview").innerHTML = `<h3>See it as a student</h3><div class="phone"><div class="c">${inner}</div></div>`;
    };
    body().addEventListener("input", preview); preview();
    const save = async (status, confirmText) => {
      const v = read(), e = check(v);
      $("#err").textContent = e; if (e) return;
      if (status === "published" && !Object.keys(v.audience).length && !confirm(confirmText || "This goes to every student. Publish?")) return;
      v.status = status;
      const q = row ? sb.from("catalog_items").update(v).eq("id", row.id).select().single() : sb.from("catalog_items").insert(v).select().single();
      const { data, error } = await q;
      if (error) { $("#err").textContent = "Could not save: " + error.message; return; }
      form(kind, data);
      $("#err").textContent = status === "published" ? "Published. Phones get it on their next open." : "Saved as draft. Students don't see drafts.";
    };
    $("#save").onclick = () => save(row && r.status === "published" ? "published" : "draft");
    $("#publish").onclick = () => save("published");
    if ($("#unpub")) $("#unpub").onclick = () => save("draft");
    if ($("#archive")) $("#archive").onclick = async () => {
      if (!confirm("Archive it? Students stop seeing it. It stays in the history.")) return;
      const { error } = await sb.from("catalog_items").update({ status: "archived" }).eq("id", row.id);
      if (error) return alert("Could not archive: " + error.message);
      list(kind);
    };
    if ($("#history")) $("#history").onclick = async () => {
      const { data, error } = await sb.from("catalog_item_versions").select("version,changed_at,row_data").eq("item_id", row.id).order("version", { ascending: false }).limit(50);
      if (error) return alert("Could not load history: " + error.message);
      $("#hist").innerHTML = `<div class="card"><h3>History</h3><table><tr><th>Version</th><th>When</th><th>Status</th><th>Title</th></tr>${data.map((h) => `<tr><td>v${h.version}</td><td>${esc(new Date(h.changed_at).toLocaleString())}</td><td>${esc(h.row_data.status)}</td><td>${esc(h.row_data.title)}</td></tr>`).join("")}</table></div>`;
    };
  }

  // Free and Plus: daily Wizard chats, daily gradings and open roads per plan (public.plan_limits; the app and the
  // AI functions read it, so a change applies without an update).
  async function plans() {
    body().innerHTML = "<p>Loading…</p>";
    const { data, error } = await sb.from("plan_limits").select("*").order("plan");
    if (error) { body().innerHTML = `<p class="err">Could not load: ${esc(error.message)}</p>`; return; }
    body().innerHTML = `<h2>Free and Plus</h2><p class="help">Daily limits per student. Leave "Open roads" empty for no limit.</p>
      ${data.map((r) => `<div class="card" data-plan="${esc(r.plan)}"><h3>${esc(r.plan === "plus" ? "Plus" : r.plan === "free" ? "Free" : r.plan)}</h3><div class="grid">
        <div><label>Wizard chats per day</label><input data-k="wizard_per_day" type="number" min="0" max="500" value="${esc(r.wizard_per_day)}"></div>
        <div><label>Gradings per day</label><input data-k="grade_per_day" type="number" min="0" max="500" value="${esc(r.grade_per_day)}"></div>
        <div><label>Open roads at once</label><input data-k="open_roads" type="number" min="1" max="50" value="${esc(r.open_roads ?? "")}"></div>
      </div><p class="err"></p><button>Save ${esc(r.plan)}</button></div>`).join("")}`;
    body().querySelectorAll("[data-plan]").forEach((card) => (card.querySelector("button").onclick = async () => {
      const g = (k) => card.querySelector(`[data-k="${k}"]`).value.trim();
      const err = card.querySelector(".err");
      const w = parseInt(g("wizard_per_day"), 10), gr = parseInt(g("grade_per_day"), 10);
      if (!(w >= 0) || !(gr >= 0)) { err.textContent = "Fill in both daily limits."; return; }
      if (!confirm(`Change the ${card.dataset.plan} plan for every student on it?`)) return;
      const { error: e } = await sb.from("plan_limits").update({ wizard_per_day: w, grade_per_day: gr, open_roads: g("open_roads") ? parseInt(g("open_roads"), 10) : null, updated_at: new Date().toISOString() }).eq("plan", card.dataset.plan);
      err.textContent = e ? "Could not save: " + e.message : "Saved.";
    }));
    appSettings();
  }
  // Proof (27 Dec): real tasks students did, sent from a proof step in app 1.4.0 and later (public.proof_submissions).
  // Admins and checkers (public.proof_reviewers) pass a proof or send it back with a note the student reads in the
  // step. A pass marks the step done when the student next opens it. Files open through a link that works 10 minutes.
  async function proof(show = "waiting") {
    body().innerHTML = "<p>Loading…</p>";
    let q = sb.from("proof_submissions").select("id,road_title,step_title,task,checks,note,link,file_path,file_name,status,reviewer_note,created_at,reviewed_at").order("created_at", { ascending: show === "waiting" }).limit(50);
    q = show === "waiting" ? q.eq("status", "waiting") : q.neq("status", "waiting");
    const { data, error } = await q;
    if (error) { body().innerHTML = `<p class="err">Could not load: ${esc(error.message)}</p>`; return; }
    const when = (t) => (t ? new Date(t).toLocaleString("en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
    body().innerHTML = `<h2>Proof</h2><p class="help">Real tasks students sent from a proof step. Pass it, or send it back with a note that says what to fix. The student sees your note in the step.</p>
      <div class="bar"><button class="${show === "waiting" ? "" : "ghost"}" data-show="waiting">Waiting</button><button class="${show === "done" ? "" : "ghost"}" data-show="done">Checked</button>${admin ? `<span style="flex:1"></span><button class="ghost" id="pf_people">Checkers</button>` : ""}</div>
      <div id="pf_people_box"></div>
      ${data.length ? "" : `<p class="help">${show === "waiting" ? "Nothing is waiting." : "Nothing checked yet."}</p>`}
      ${data.map((r) => `<div class="card" data-id="${esc(r.id)}">
        <div class="help">${esc(r.road_title)} · sent ${esc(when(r.created_at))}${r.reviewed_at ? " · checked " + esc(when(r.reviewed_at)) : ""}</div>
        <h3>${esc(r.step_title)}</h3>
        ${r.task ? `<p><b>Task:</b> ${esc(r.task)}</p>` : ""}
        ${(r.checks || []).length ? `<p class="help">Look for: ${(r.checks || []).map(esc).join(" · ")}</p>` : ""}
        ${r.note ? `<p style="white-space:pre-wrap;background:#f3f6f1;border-radius:12px;padding:10px">${esc(r.note)}</p>` : ""}
        ${r.link ? `<p><a href="${esc(r.link)}" target="_blank" rel="noopener noreferrer">${esc(r.link)}</a></p>` : ""}
        ${r.file_path ? `<p><button class="ghost" data-file="${esc(r.file_path)}">Open ${esc(r.file_name || "the file")}</button></p>` : ""}
        ${r.status === "waiting" ? `<label>Note for the student (needed to send it back)</label><textarea data-k="note" maxlength="1500" style="min-height:70px"></textarea>
          <p class="err"></p><div class="bar"><button data-do="passed">Pass</button><button class="ghost" data-do="returned">Send back</button></div>`
        : `<p><b>${r.status === "passed" ? "Passed" : "Sent back"}</b>${r.reviewer_note ? ": " + esc(r.reviewer_note) : ""}</p>`}
      </div>`).join("")}`;
    body().querySelectorAll("[data-show]").forEach((b) => (b.onclick = () => proof(b.dataset.show)));
    body().querySelectorAll("[data-file]").forEach((b) => (b.onclick = async () => {
      const { data: u, error: e } = await sb.storage.from("student-uploads").createSignedUrl(b.dataset.file, 600);
      if (e) { alert("Could not open the file: " + e.message); return; }
      window.open(u.signedUrl, "_blank", "noopener");
    }));
    body().querySelectorAll("[data-do]").forEach((b) => (b.onclick = async () => {
      const card = b.closest("[data-id]");
      const note = card.querySelector('[data-k="note"]').value.trim();
      const err = card.querySelector(".err");
      if (b.dataset.do === "returned" && !note) { err.textContent = "Write what the student should fix."; return; }
      const { error: e } = await sb.rpc("review_proof", { p_id: card.dataset.id, p_status: b.dataset.do, p_note: note || null });
      if (e) { err.textContent = e.message.includes("not_waiting") ? "Someone already checked this one." : "Could not save: " + e.message; return; }
      card.remove();
    }));
    const pp = body().querySelector("#pf_people");
    if (pp) pp.onclick = () => {
      body().querySelector("#pf_people_box").innerHTML = `<div class="card"><h3>Checkers</h3><p class="help">Admins can always check. Add a senior by the Google email they sign in to Olio with; they see only this tab.</p>
        <div class="grid"><div><label for="pf_email">Email</label><input id="pf_email" type="email"></div></div><p class="err"></p>
        <div class="bar"><button id="pf_add">Add checker</button><button class="ghost" id="pf_rm">Remove checker</button></div></div>`;
      const go = async (on) => {
        const box = body().querySelector("#pf_people_box"), email = box.querySelector("#pf_email").value.trim(), err = box.querySelector(".err");
        if (!email) { err.textContent = "Add the email."; return; }
        const { error: e } = await sb.rpc("set_proof_reviewer", { p_email: email, p_on: on });
        err.textContent = e ? (e.message.includes("no_such_user") ? "Nobody has signed in to Olio with that email yet." : "Could not save: " + e.message) : on ? "Added." : "Removed.";
      };
      body().querySelector("#pf_add").onclick = () => go(true);
      body().querySelector("#pf_rm").onclick = () => go(false);
    };
  }

  // App settings (public.app_config, 27 Dec): the Plus price, the Wizard's talk time a day and his ready questions.
  // Phones get them through my_plan(); app 1.4.0 and later reads them. An empty box keeps the app's own default.
  async function appSettings() {
    const box = document.createElement("div");
    box.className = "card";
    body().appendChild(box);
    const { data, error } = await sb.from("app_config").select("key,value");
    if (error) { box.innerHTML = `<p class="err">Could not load the app settings: ${esc(error.message)}</p>`; return; }
    const cur = Object.fromEntries((data || []).map((r) => [r.key, r.value]));
    const str = (k) => (cur[k] == null ? "" : String(cur[k]));
    const prompts = (Array.isArray(cur.wizard_prompts) ? cur.wizard_prompts : []).flatMap((c) => (c.prompts || []).map((q) => [c.en, c.bn || "", q.en, q.bn || ""].join(" | ").replace(/( \| )+$/, ""))).join("\n");
    box.innerHTML = `<h3>App settings</h3><p class="help">For app 1.4.0 and later. Leave a box empty to keep the app's own default: no price shown, 60 seconds of Wizard time a day on Free, no limit on Plus, the built-in questions.</p>
      <div class="grid">
        <div><label for="as_price">Plus price, as students read it</label><input id="as_price" maxlength="60" placeholder="250 taka a month" value="${esc(str("plus_price"))}"></div>
        <div><label for="as_price_bn">Plus price (Bangla)</label><input id="as_price_bn" maxlength="60" value="${esc(str("plus_price_bn"))}"></div>
        <div><label for="as_free">Wizard seconds a day, Free</label><input id="as_free" type="number" min="10" max="86400" placeholder="60" value="${esc(str("wizard_seconds_free"))}"></div>
        <div><label for="as_plus">Wizard seconds a day, Plus (0 = no limit)</label><input id="as_plus" type="number" min="0" max="86400" value="${esc(str("wizard_seconds_plus"))}"></div>
      </div>
      <label for="as_prompts">The Wizard's ready questions: one per line, as  category | category (Bangla) | question | question (Bangla)</label>
      <p class="help">Lines with the same category go together, in this order. Empty keeps the built-in questions. Example:  Exams | পরীক্ষা | Quiz me on chapter 1 | প্রথম অধ্যায় থেকে প্রশ্ন করো</p>
      <textarea id="as_prompts" style="min-height:160px">${esc(prompts)}</textarea>
      <p class="err"></p><button id="as_save">Save app settings</button>`;
    box.querySelector("#as_save").onclick = async () => {
      const g = (id) => box.querySelector(id).value.trim();
      const err = box.querySelector(".err");
      const cats = [];
      for (const [i, l] of g("#as_prompts").split("\n").map((x) => x.trim()).filter(Boolean).entries()) {
        const [en, bn, q, qbn] = l.split("|").map((x) => x.trim());
        if (!en || !q) { err.textContent = `Question line ${i + 1} needs a category and a question.`; return; }
        let c = cats.find((x) => x.en === en);
        if (!c) { c = { id: en.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "c" + cats.length, en, bn: bn || "", prompts: [] }; cats.push(c); }
        c.prompts.push({ en: q, bn: qbn || "" });
      }
      const free = g("#as_free"), plus = g("#as_plus");
      if (free && !(parseInt(free, 10) >= 10)) { err.textContent = "Free Wizard seconds must be 10 or more."; return; }
      if (plus && !(parseInt(plus, 10) >= 0)) { err.textContent = "Plus Wizard seconds must be 0 or more."; return; }
      const want = {
        plus_price: g("#as_price") || null, plus_price_bn: g("#as_price_bn") || null,
        wizard_seconds_free: free ? parseInt(free, 10) : null, wizard_seconds_plus: plus ? parseInt(plus, 10) : null,
        wizard_prompts: cats.length ? cats : null,
      };
      if (!confirm("Change these settings for every student with app 1.4.0 or later?")) return;
      const up = Object.entries(want).filter(([, v]) => v !== null).map(([key, value]) => ({ key, value, updated_at: new Date().toISOString() }));
      const gone = Object.entries(want).filter(([, v]) => v === null).map(([k]) => k);
      const a = up.length ? await sb.from("app_config").upsert(up) : { error: null };
      const b = gone.length ? await sb.from("app_config").delete().in("key", gone) : { error: null };
      const e = a.error || b.error;
      err.textContent = e ? "Could not save: " + e.message : "Saved. Phones pick it up the next time they open Olio.";
    };
  }

  // Brief: the news cards the brief-fetch job brings in (last 3 days). The team writes what the Wizard says (wisdom),
  // the dragon's task and the cards "Keep it" puts into recall, in public.brief_note. The app shows exactly that and
  // generates nothing; with no note it shows the card's own one-line summary. Hide takes a card out of the app.
  async function brief(open) {
    body().innerHTML = "<p>Loading…</p>";
    const since = new Date(Date.now() - 3 * 86400000).toISOString();
    const [{ data: items, error }, { data: feeds }] = await Promise.all([
      sb.from("brief_item").select("id,type,headline,summary,source_name,source_url,published_at,topics").gte("published_at", since).order("published_at", { ascending: false }).limit(200),
      sb.from("brief_source").select("id,name,type,topics,enabled,last_status,last_fetched_at,note").order("name"),
    ]);
    if (error) { body().innerHTML = `<p class="err">Could not load: ${esc(error.message)}</p>`; return; }
    const ids = (items || []).map((x) => x.id);
    const notes = {};
    for (let i = 0; i < ids.length; i += 100) {
      const { data } = await sb.from("brief_note").select("*").in("item_id", ids.slice(i, i + 100));
      (data || []).forEach((n) => (notes[n.item_id] = n));
    }
    const topics = [...new Set((items || []).flatMap((x) => x.topics || []))].sort();
    body().innerHTML = `<div class="bar"><h2 style="flex:1">Brief</h2><input id="q" placeholder="Search headlines" style="max-width:220px">
      <select id="tp" style="max-width:160px"><option value="">All topics</option>${topics.map((t) => `<option>${esc(t)}</option>`).join("")}</select>
      <label style="width:auto"><input type="checkbox" id="bare" style="width:auto"> Without a note</label>
      <label style="width:auto"><input type="checkbox" id="opp" style="width:auto"> Opportunities only</label></div>
      <p class="help"><b>Radar inbox:</b> tick "Opportunities only" to see scholarships, internships, jobs and study-abroad cards. "To Radar" opens a new Radar deadline filled from the card. Open the source, check the real closing date and the apply link, then publish. Students see it at once, with reminders 7, 3 and 1 days before.</p>
      <p class="help">The Wizard and the dragon say only what you write here. Cards with no note show their one-line summary. Cards leave after 14 days, with their notes.</p>
      <div id="ed"></div><div class="card" id="tbl"></div>
      <h3>Feeds</h3><div class="card"><table><tr><th>Feed</th><th>Topics</th><th>Last run</th><th>On</th></tr>${(feeds || []).map((f) => `<tr><td><b>${esc(f.name)}</b> <span class="help">${esc(f.type)}</span>${f.note ? `<div class="help">${esc(f.note)}</div>` : ""}</td><td>${esc((f.topics || []).join(", "))}</td><td class="help">${esc(f.last_status || "")} ${f.last_fetched_at ? esc(f.last_fetched_at.slice(0, 16).replace("T", " ")) + " UTC" : ""}</td><td><input type="checkbox" data-feed="${esc(f.id)}" ${f.enabled ? "checked" : ""} style="width:auto" aria-label="Feed on"></td></tr>`).join("")}</table><p class="help">Turning a feed off hides its cards in the app.</p>
      <h3 style="margin-top:14px">Add a feed</h3><p class="help">Public RSS or Atom feeds only (most news, scholarship and job sites have one: look for "RSS" or add /feed to the site). New cards arrive at the next run (00:30 and 10:30 UTC). A site with no feed can't be added here yet.</p>
      <div class="grid"><div><label for="nf_name">Name</label><input id="nf_name" maxlength="60" placeholder="e.g. Scholarship Positions"></div><div><label for="nf_url">Feed address (https)</label><input id="nf_url" placeholder="https://example.com/feed/"></div></div>
      <div class="grid"><div><label for="nf_type">Kind</label><select id="nf_type"><option value="news">News and opportunities</option><option value="job">Job listings</option></select></div>
      <div><label>Topics (pick 1 to 3)</label><div>${["jobs", "internships", "scholarships", "study_abroad", "business", "startups", "tech", "bangladesh", "world", "science", "climate", "sports"].map((t) => `<label style="width:auto;display:inline-block;margin-right:8px"><input type="checkbox" data-nft="${t}" style="width:auto"> ${t}</label>`).join("")}</div></div></div>
      <p class="err" id="nf_e"></p><button id="nf_add">Add feed</button></div>`;
    const B = body();
    const table = () => {
      const q = B.querySelector("#q").value.trim().toLowerCase(), tp = B.querySelector("#tp").value, bare = B.querySelector("#bare").checked, opp = B.querySelector("#opp").checked;
      const OPP = ["scholarships", "internships", "jobs", "study_abroad"];
      const rows = (items || []).filter((x) => (!q || x.headline.toLowerCase().includes(q)) && (!tp || (x.topics || []).includes(tp)) && (!bare || !notes[x.id]) && (!opp || x.type === "job" || (x.topics || []).some((t) => OPP.includes(t))));
      B.querySelector("#tbl").innerHTML = rows.length ? `<table><tr><th>Headline</th><th>Topics</th><th>Note</th><th></th></tr>${rows.map((x) => { const n = notes[x.id];
        return `<tr><td><b>${esc(x.headline)}</b><div class="help">${esc(x.source_name)} · ${esc((x.published_at || "").slice(0, 10))}</div></td><td>${esc((x.topics || []).join(", "))}</td>
        <td>${n ? (n.hidden ? "Hidden" : [n.wisdom && "Wisdom", n.dragon_task && "Task", (n.cards || []).length && `${n.cards.length} cards`].filter(Boolean).join(", ") || "Tags only") : "<span class='help'>None</span>"}</td>
        <td><button class="ghost" data-open="${esc(x.id)}">Open</button> <button class="ghost" data-radar="${esc(x.id)}">To Radar</button></td></tr>`; }).join("")}</table>` : "<p class='help'>Nothing matches.</p>";
      B.querySelectorAll("[data-open]").forEach((b) => (b.onclick = () => editor(b.dataset.open)));
      B.querySelectorAll("[data-radar]").forEach((b) => (b.onclick = () => {
        const x = items.find((y) => y.id === b.dataset.radar), t = x.topics || [];
        const type = t.includes("scholarships") || t.includes("study_abroad") ? "scholarship" : t.includes("internships") ? "internship" : t.includes("jobs") || x.type === "job" ? "job" : "event";
        // No deadline is filled in: the team reads it from the source. Nothing is guessed.
        form("radar", null, { title: x.headline.slice(0, 90), payload: { radar_type: type, organizer: (x.source_name || "").slice(0, 80), link: x.source_url, note: (x.summary || "").slice(0, 140), add_step: "no" } });
      }));
    };
    const editor = (id) => {
      const x = items.find((y) => y.id === id), n = notes[id] || {};
      const lines = (n.cards || []).map((c) => [c.front, c.back, c.front_bn || "", c.back_bn || ""].join(" | ")).join("\n");
      const ed = B.querySelector("#ed");
      ed.innerHTML = `<div class="card"><h3>${esc(x.headline)}</h3><p class="help">${esc(x.summary || "")} <a href="${esc(x.source_url)}" target="_blank" rel="noopener">Source</a></p>
        <div class="grid">
          <div><label>The Wizard's wisdom (English, up to 400)</label><textarea data-k="wisdom" maxlength="400">${esc(n.wisdom || "")}</textarea></div>
          <div><label>The Wizard's wisdom (Bangla)</label><textarea data-k="wisdom_bn" maxlength="500">${esc(n.wisdom_bn || "")}</textarea></div>
          <div><label>The dragon's task (English, up to 200)</label><textarea data-k="dragon_task" maxlength="200">${esc(n.dragon_task || "")}</textarea></div>
          <div><label>The dragon's task (Bangla)</label><textarea data-k="dragon_task_bn" maxlength="260">${esc(n.dragon_task_bn || "")}</textarea></div>
        </div>
        <label>Recall cards, up to 5, one per line: front | back | front (Bangla) | back (Bangla)</label><textarea data-k="cards" rows="4">${esc(lines)}</textarea>
        <label>Extra words for the dragon to match roads (comma between), e.g. ielts, cv, bcs</label><input data-k="tags" value="${esc((n.tags || []).join(", "))}">
        <label style="width:auto"><input type="checkbox" data-k="hidden" style="width:auto" ${n.hidden ? "checked" : ""}> Hide this card in the app</label>
        <p class="help">Write only what the source says. No dates, fees, prizes or links that are not in the article.</p>
        <p class="err" id="e"></p><button id="save">Save note</button> ${notes[id] ? `<button class="ghost" id="del">Remove note</button>` : ""} <button class="ghost" id="close">Close</button></div>`;
      const v = (k) => ed.querySelector(`[data-k="${k}"]`);
      ed.querySelector("#close").onclick = () => (ed.innerHTML = "");
      ed.querySelector("#save").onclick = async () => {
        const cards = v("cards").value.split("\n").map((l) => l.split("|").map((p) => p.trim())).filter((p) => p[0] && p[1]).map(([front, back, front_bn, back_bn]) => ({ front, back, ...(front_bn ? { front_bn } : {}), ...(back_bn ? { back_bn } : {}) }));
        if (cards.length > 5) { ed.querySelector("#e").textContent = "Up to 5 cards."; return; }
        const row = { item_id: id, wisdom: v("wisdom").value.trim() || null, wisdom_bn: v("wisdom_bn").value.trim() || null, dragon_task: v("dragon_task").value.trim() || null, dragon_task_bn: v("dragon_task_bn").value.trim() || null,
          cards, tags: v("tags").value.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 12), hidden: v("hidden").checked, updated_at: new Date().toISOString() };
        const { data, error: e } = await sb.from("brief_note").upsert(row).select().single();
        if (e) { ed.querySelector("#e").textContent = "Could not save: " + e.message; return; }
        notes[id] = data; ed.querySelector("#e").textContent = "Saved. Phones pick it up within about 30 minutes."; table();
      };
      const del = ed.querySelector("#del");
      if (del) del.onclick = async () => {
        if (!confirm("Remove the team's note from this card?")) return;
        const { error: e } = await sb.from("brief_note").delete().eq("item_id", id);
        if (e) { ed.querySelector("#e").textContent = "Could not remove: " + e.message; return; }
        delete notes[id]; ed.innerHTML = ""; table();
      };
      ed.scrollIntoView({ behavior: "smooth" });
    };
    B.querySelector("#q").oninput = table; B.querySelector("#tp").onchange = table; B.querySelector("#bare").onchange = table; B.querySelector("#opp").onchange = table;
    B.querySelectorAll("[data-feed]").forEach((c) => (c.onchange = async () => {
      if (!confirm(`${c.checked ? "Turn on" : "Turn off"} this feed for every student?`)) { c.checked = !c.checked; return; }
      const { error: e } = await sb.from("brief_source").update({ enabled: c.checked }).eq("id", c.dataset.feed);
      if (e) { alert("Could not save: " + e.message); c.checked = !c.checked; }
    }));
    B.querySelector("#nf_add").onclick = async () => {
      const name = B.querySelector("#nf_name").value.trim(), url = B.querySelector("#nf_url").value.trim(), type = B.querySelector("#nf_type").value;
      const topics = [...B.querySelectorAll("[data-nft]:checked")].map((c) => c.dataset.nft);
      const e = B.querySelector("#nf_e");
      if (!name) return (e.textContent = "Give the feed a name.");
      if (!/^https:\/\/[^\s]+$/.test(url)) return (e.textContent = "The feed address must start with https://");
      if (topics.length < 1 || topics.length > 3) return (e.textContent = "Pick 1 to 3 topics.");
      const id = (name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30) || "feed") + "-" + Math.random().toString(36).slice(2, 6);
      const { error: err } = await sb.from("brief_source").insert({ id, name, type, feed_url: url, topics, enabled: true });
      if (err) return (e.textContent = "Could not add: " + err.message);
      brief();
    };
    table();
    if (open) editor(open);
  }

  // Health: one Dhaka day's numbers (olio_health, admins only) and the latest alerts. The same numbers go to the team
  // Gmail every morning at 8 (ops-daily), when the Resend key is set.
  async function health(day) {
    day = day || today();
    body().innerHTML = "<p>Loading…</p>";
    const [{ data: h, error }, { data: al }] = await Promise.all([sb.rpc("olio_health", { p_day: day }), sb.from("ops_alerts").select("kind,detail,at").order("at", { ascending: false }).limit(10)]);
    if (error) { body().innerHTML = `<p class="err">Could not load: ${esc(error.message)}</p>`; return; }
    const names = { road: "Build a road", road_step: "Write a step", grade: "Grade an answer", wizard: "Wizard chat", arena: "Arena" };
    const kv = (o) => Object.entries(o || {}).map(([k, n]) => `${esc(names[k] || k)} ${esc(n)}`).join(", ") || "none";
    const row = (k, v) => `<tr><td class="help">${esc(k)}</td><td><b>${v}</b></td></tr>`;
    body().innerHTML = `<div class="bar"><h2 style="flex:1">Health</h2><input id="day" type="date" value="${esc(day)}" style="max-width:180px"></div>
      <p class="help">Numbers for one day in Dhaka time. Every morning at 8 the team Gmail gets yesterday's, with any alerts.</p>
      <div class="card"><table>
      ${row("New students", `${esc(h.new_students)} (${esc(h.new_with_google)} with Google)`)}
      ${row("Active students", esc(h.active_students))}
      ${row("Steps proven", `${esc(h.steps_proven)}${Object.keys(h.steps_proven_by_kind || {}).length ? " (" + kv(h.steps_proven_by_kind) + ")" : ""}`)}
      ${row("Roads finished", esc(h.roads_finished))}
      ${row("AI calls", kv(h.ai_calls))}
      ${row("Road AI errors", esc(h.ai_road_errors))}
      ${row("Notifications", `${esc(h.push_sent)} sent, ${esc(h.push_failed)} failed`)}
      ${row("AI cost", h.ai_cost_usd == null ? "not counted: set a cost per call in AI settings" : `$${esc(h.ai_cost_usd)} ($${esc(h.ai_cost_per_active_usd ?? 0)} per active student)`)}
      </table>${(h.ai_near_cap || []).length ? `<p class="err">Near today's cap: ${esc(h.ai_near_cap.map((k) => names[k] || k).join(", "))}</p>` : ""}</div>
      <h3>Latest alerts</h3><div class="card">${(al || []).length ? `<table>${al.map((a) => `<tr><td class="help">${esc(a.at.slice(0, 16).replace("T", " "))} UTC</td><td>${esc(a.detail)}</td></tr>`).join("")}</table>` : "<p class='help'>None.</p>"}</div>`;
    body().querySelector("#day").onchange = (e) => health(e.target.value);
  }

  async function aiSettings() {
    body().innerHTML = "<p>Loading…</p>";
    const { data, error } = await sb.from("ai_settings").select("*").order("job");
    if (error) { body().innerHTML = `<p class="err">Could not load: ${esc(error.message)}</p>`; return; }
    const label = Object.fromEntries(JOBS);
    body().innerHTML = `<h2>AI settings</h2><p class="help">Each AI job reads its row within a minute of a change. Change one thing at a time and test it on your phone. Empty limits keep the built-in ones (Wizard and grading per-student limits come from Free and Plus).</p>
      ${data.map((r) => `<div class="card" data-job="${esc(r.job)}"><h3>${esc(label[r.job] || r.job)}</h3><div class="grid">
        <div><label>Model</label><input data-k="model" value="${esc(r.model)}"></div>
        <div><label>Fallback model</label><input data-k="fallback_model" value="${esc(r.fallback_model || "")}"></div>
        <div><label>Temperature (0 to 2)</label><input data-k="temperature" type="number" step="0.1" min="0" max="2" value="${esc(r.temperature)}"></div>
        <div><label>Max answer length (tokens)</label><input data-k="max_output_tokens" type="number" value="${esc(r.max_output_tokens ?? "")}"></div>
        <div><label>Per student per day</label><input data-k="daily_per_user" type="number" min="1" max="1000" value="${esc(r.daily_per_user ?? "")}"></div>
        <div><label>All students per day</label><input data-k="daily_total" type="number" min="1" max="100000" value="${esc(r.daily_total ?? "")}"></div>
        <div><label>Cost per call, USD (estimate)</label><input data-k="cost_per_call_usd" type="number" min="0" max="1" step="0.0001" value="${esc(r.cost_per_call_usd ?? "")}"></div>
        <div><label>On</label><select data-k="enabled"><option value="true" ${r.enabled ? "selected" : ""}>On</option><option value="false" ${r.enabled ? "" : "selected"}>Off</option></select></div>
      </div>
      <label>Extra instructions (added to the prompt)</label><textarea data-k="extra_instructions" maxlength="800">${esc(r.extra_instructions || "")}</textarea>
      <label>Blocked topics (comma separated)</label><input data-k="blocked_topics" value="${esc((r.blocked_topics || []).join(", "))}">
      <p class="err"></p><button>Save ${esc(label[r.job] || r.job)}</button><span class="help"> Last changed ${esc(new Date(r.updated_at).toLocaleString())}</span></div>`).join("")}`;
    body().querySelectorAll("[data-job]").forEach((card) => (card.querySelector("button").onclick = async () => {
      const g = (k) => card.querySelector(`[data-k="${k}"]`).value.trim();
      const t = parseFloat(g("temperature"));
      const err = card.querySelector(".err");
      if (!/^gemini-[a-z0-9.-]+$/i.test(g("model"))) { err.textContent = "The model must be a Gemini model name, like gemini-3.5-flash-lite."; return; }
      if (g("fallback_model") && !/^gemini-[a-z0-9.-]+$/i.test(g("fallback_model"))) { err.textContent = "The fallback must be a Gemini model name, or empty."; return; }
      const int = (k) => (g(k) ? parseInt(g(k), 10) : null);
      if (!(t >= 0 && t <= 2)) { err.textContent = "Temperature is between 0 and 2."; return; }
      if (!confirm("Every student's next AI call uses this. Save?")) return;
      const upd = {
        model: g("model"), fallback_model: g("fallback_model") || null, temperature: t,
        max_output_tokens: g("max_output_tokens") ? parseInt(g("max_output_tokens"), 10) : null,
        enabled: g("enabled") === "true", extra_instructions: g("extra_instructions") || null,
        blocked_topics: g("blocked_topics").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean),
        daily_per_user: int("daily_per_user"), daily_total: int("daily_total"),
        cost_per_call_usd: g("cost_per_call_usd") ? Number(g("cost_per_call_usd")) : null,
        updated_at: new Date().toISOString(),
      };
      const { error: e } = await sb.from("ai_settings").update(upd).eq("job", card.dataset.job);
      err.textContent = e ? "Could not save: " + e.message : "Saved.";
    }));
  }
}

if (typeof window !== "undefined") window.OlioControlRoom = { mount };
