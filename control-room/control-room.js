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
   v3 (29 Dec): roles. Everyone on the team list sees the Overview and every tab, view only. Editors also add
   senior roads, partner roads and ready roads (their own, sent to the super admin for review). Only the super
   admin changes anything else. The database decides (public.admins.role, is_admin() = super admin only); the
   screens only hide what the database would refuse anyway.
   Usage: mount(element, supabaseClient). Works alone (index.html) or as a tab inside the console. */
import { compileArenaScript } from "./arena-script.js";

const STAGES = [["university", "In university"], ["final_year", "Final year"], ["graduated", "Just graduated"], ["working", "Working, want a change"]];
const FIELDS = [["business", "Business"], ["engineering", "Engineering"], ["science", "Science"], ["medicine", "Medicine"], ["arts", "Arts and humanities"], ["other", "Other"]];
const GOALS = [["first_job", "First job"], ["internship", "Internship"], ["study_abroad", "Study abroad"], ["govt_job", "Government job (BCS)"], ["start_something", "Start something"], ["better_grades", "Better grades"], ["not_sure", "Not sure yet"]];

// Each kind: its label, a one-line help, and its own payload fields (common fields are added to every form).
// Field types: text, textarea, url, select, lines (one item per line, parts split by " | ").
// Start question lines (declared before KINDS, which uses them).
const ASK_PARTS = ["id", "question", "answers", "replies", "faces", "sets", "roads"];
const ASK_PARTS_BN = ["id", "question", "answers", "replies"];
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
      { key: "steps", label: "Steps: one per line, as  kind | title | done when | link | task | checks | deck or senior's note | show when", type: "lines", parts: ["kind", "title", "done_when", "link", "task", "checks", "extra", "show_when"], need: ["kind", "title", "done_when"], kinds: ["do", "learn", "compare", "perform", "lesson", "flashcards", "speak", "proof", "use"], required: true, minItems: 3, maxItems: 12,
        help: "Only the first three are needed; leave the rest empty (keep the | between). learn + a flashcard deck's title: a quiz from its cards, passed to move on. compare + what a senior did at this step: the student writes what they'd copy or skip. perform + an Arena scenario's title: a practice run that must be passed. task + 2 or more checks (separated by ;): graded against your checks. Otherwise the AI writes the step when it opens. App 1.4.0 and later also: lesson + the text in the last part (\" // \" starts a new paragraph; the link can be a picture, a YouTube video or a page). flashcards + a deck's title in the last part: cards to turn over. speak + what to say as the task, and the words they must use as checks: the phone listens. proof + the real task as the task, and what a checker looks for as checks: the student sends a note, link or file, and it is checked in the Proof tab. Example:  compare | How Rafi prepared | Reflection written | | | | I practised 10 answers out loud with a friend.  Show when (app 1.4.0, the Wizard's start questions below): key=answer,answer; key2=answer keeps the step only for those answers, and usual also keeps it for students who skip the questions. use | another road's id or tag #2 borrows that road's step 2. Example:  do | Turn your club work into CV lines | Two lines written | | ... | ... | | has=club,job" },
      { key: "ask_hello", label: "The Wizard's start questions (app 1.4.0): his hello (optional)", type: "text", max: 240,
        help: "Before the road starts, the Wizard asks these, reacts to each answer, and keeps only the steps whose show when fits. No AI. Empty questions: the default set in App settings, or the app's own four." },
      { key: "ask_hello_bn", label: "His hello (Bangla, optional)", type: "text", max: 240 },
      { key: "ask_lines", label: "Start questions: one per line, as  id | question | answers | his replies | faces | days and minutes | a better road", type: "lines", parts: ASK_PARTS, need: ["id", "question", "answers"], maxItems: 5,
        help: "Answers: apply = I'm applying now; have = I already have one. A * after the id lets them pick several. Replies: apply = A real post to aim at!  Faces (happy, curious, thinking, impressed): apply = impressed.  Days and minutes: week = 7 days; month = 30 days 20 min.  A better road (its id or a tag) the Wizard offers to switch to: have = polish-cv.  An id of stage, field or goal offers the sign-up answer first (use the sign-up's ids, like final_year). Example:  when | When do you need it ready? | week = This week; month = This month | week = Then we keep it tight. | week = impressed | week = 7 days; month = 30 days" },
      { key: "ask_lines_bn", label: "Start questions in Bangla (optional):  id | question | answers | his replies, with the same ids", type: "lines", parts: ASK_PARTS_BN, need: ["id"] },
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

const statusName = (s) => ({ in_review: "waiting for review" }[s] || s);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const today = () => new Date(Date.now() + 6 * 3600e3).toISOString().slice(0, 10); // Dhaka date
const linesToItems = (text, parts) => String(text || "").split("\n").map((l) => l.trim()).filter(Boolean)
  .map((l) => { const bits = l.split("|").map((b) => b.trim()); const o = {}; parts.forEach((p, i) => { if (bits[i]) o[p] = bits[i]; }); return o; });
// The Wizard's start questions (30 Dec, app 1.4.0): lines as written in the control room become the "ask" the app
// reads (lib/data/road_ask.dart). One question per line:
//   id | question | answers | the Wizard's replies | faces | days and minutes | a better road
// answers "apply = I'm applying now; have = I already have one" (add * after the id to let them pick several),
// replies "apply = A real post!", faces "apply = impressed" (happy, curious, thinking, impressed),
// days and minutes "week = 7 days; month = 30 days 20 min", a better road "have = polish-cv" (its id or a tag).
// Bangla lines: id | question | answers | replies, with the same ids.
const ASK_FACES = ["happy", "curious", "thinking", "impressed"];
const compileAsk = (lines, bnLines, hello, helloBn) => {
  const rows = Array.isArray(lines) ? lines : [];
  if (!rows.length) return { ask: null, error: "" };
  const pairs = (t) => Object.fromEntries(String(t || "").split(";").map((x) => x.trim()).filter((x) => x.includes("=")).map((x) => { const i = x.indexOf("="); return [x.slice(0, i).trim(), x.slice(i + 1).trim()]; }).filter(([k, v]) => k && v));
  const bn = Object.fromEntries((Array.isArray(bnLines) ? bnLines : []).map((l) => [String(l.id || "").replace("*", "").trim(), l]));
  const questions = [];
  for (const [i, l] of rows.entries()) {
    const at = `Start question ${i + 1}`;
    const multi = String(l.id || "").includes("*"), id = String(l.id || "").replace("*", "").trim();
    if (!/^[a-z0-9_-]{1,24}$/i.test(id)) return { ask: null, error: `${at}: the id is one short word, like why or when.` };
    if (!l.question) return { ask: null, error: `${at}: write the question.` };
    const ans = pairs(l.answers), replies = pairs(l.replies), faces = pairs(l.faces), sets = pairs(l.sets), roads = pairs(l.roads);
    const b = bn[id] || {}, ansBn = pairs(b.answers), repBn = pairs(b.replies);
    const ids = Object.keys(ans);
    if (ids.length < 2 || ids.length > 6) return { ask: null, error: `${at}: write 2 to 6 answers as id = words, separated by ;` };
    for (const [k, f] of Object.entries(faces)) if (!ASK_FACES.includes(f.toLowerCase())) return { ask: null, error: `${at}: the face for ${k} must be ${ASK_FACES.join(", ")}.` };
    for (const k of [...Object.keys(replies), ...Object.keys(faces), ...Object.keys(sets), ...Object.keys(roads)]) if (!ids.includes(k)) return { ask: null, error: `${at}: ${k} is not one of the answers (${ids.join(", ")}).` };
    const options = ids.map((k) => {
      const o = { id: k, label: ans[k] };
      if (ansBn[k]) o.label_bn = ansBn[k];
      if (replies[k]) o.reply = replies[k];
      if (repBn[k]) o.reply_bn = repBn[k];
      if (faces[k]) o.face = faces[k].toLowerCase();
      if (roads[k]) o.road = roads[k].toLowerCase();
      const d = /(\d+)\s*day/i.exec(sets[k] || ""), m = /(\d+)\s*min/i.exec(sets[k] || "");
      if (d) o.days = parseInt(d[1], 10);
      if (m) o.minutes = parseInt(m[1], 10);
      return o;
    });
    const q = { id, q: l.question, options };
    if (b.question) q.q_bn = b.question;
    if (multi) q.multi = true;
    if (["stage", "field", "goal"].includes(id)) q.from = id;
    questions.push(q);
  }
  if (questions.length > 5) return { ask: null, error: "At most 5 start questions." };
  const ask = { questions };
  if (hello) ask.hello = hello;
  if (helloBn) ask.hello_bn = helloBn;
  return { ask, error: "" };
};
const askToLines = (ask) => (ask && Array.isArray(ask.questions) ? ask.questions : []).map((q) => {
  const os = q.options || [], j = (f) => os.filter(f.has).map((o) => `${o.id} = ${f.v(o)}`).join("; ");
  return [q.id + (q.multi ? "*" : ""), q.q || "", os.map((o) => `${o.id} = ${o.label}`).join("; "), j({ has: (o) => o.reply, v: (o) => o.reply }), j({ has: (o) => o.face, v: (o) => o.face }),
    j({ has: (o) => o.days || o.minutes, v: (o) => [o.days ? `${o.days} days` : "", o.minutes ? `${o.minutes} min` : ""].filter(Boolean).join(" ") }), j({ has: (o) => o.road, v: (o) => o.road })].join(" | ").replace(/( \| )+$/, "");
}).join("\n");
const askToLinesBn = (ask) => (ask && Array.isArray(ask.questions) ? ask.questions : []).filter((q) => q.q_bn || (q.options || []).some((o) => o.label_bn || o.reply_bn)).map((q) =>
  [q.id, q.q_bn || "", (q.options || []).filter((o) => o.label_bn).map((o) => `${o.id} = ${o.label_bn}`).join("; "), (q.options || []).filter((o) => o.reply_bn).map((o) => `${o.id} = ${o.reply_bn}`).join("; ")].join(" | ").replace(/( \| )+$/, "")).join("\n");
const itemsToLines = (items, parts) => (Array.isArray(items) ? items : []).map((o) => parts.map((p) => o[p] || "").join(" | ").replace(/( \| )+$/, "")).join("\n");

const css = `
@font-face{font-family:"Poppins";src:url("assets/Poppins-SemiBold.ttf") format("truetype");font-weight:600;font-display:swap}
@font-face{font-family:"Poppins";src:url("assets/Poppins-Bold.ttf") format("truetype");font-weight:700;font-display:swap}
@font-face{font-family:"Inter";src:url("assets/Inter-400.ttf") format("truetype");font-weight:400;font-display:swap}
@font-face{font-family:"Inter";src:url("assets/Inter-600.ttf") format("truetype");font-weight:600;font-display:swap}
html,body{background:#0E1A13}
body{background:linear-gradient(180deg,#0F1A14 0,#1E3328 100%) fixed;min-height:100vh}
.ocr{--bg:#0E1A13;--card:#1F2D24;--card2:#243429;--sage:#2A3A2F;--field:#16241B;--line:#33473A;--line1:#2C3F33;
  --ink:#EEF1E8;--mute:#A9B8AC;--faint:#4A5E50;--gold:#E2C070;--gold2:#3A3424;--clay:#B4623F;--clayLip:#7E4128;--claySoft:#3A2A22;--good:#8FC9A3;--warn:#E59A74;
  --g:var(--gold);--g2:var(--gold2);
  font:15px/1.5 Inter,system-ui,sans-serif;color:var(--ink);max-width:760px;margin:0 auto;padding:0 16px 120px;box-sizing:border-box;-webkit-font-smoothing:antialiased}
.ocr *{box-sizing:border-box}
.ocr ::selection{background:#E2C07055}
.ocr h1,.ocr h2,.ocr h3{font-family:Poppins,Inter,sans-serif;font-weight:700;margin:.2em 0 .4em;letter-spacing:-.01em;color:var(--ink)}
.ocr h1{font-size:24px}.ocr h2{font-size:22px}.ocr h3{font-size:13px;font-weight:600;text-transform:uppercase;letter-spacing:.08em;color:var(--mute);margin:26px 0 10px}
.ocr a{color:var(--gold)}
.ocr .top{position:sticky;top:0;z-index:6;margin:0 -16px;padding:12px 16px 0;background:#0E1A13e8;backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border-bottom:1px solid #33473A80}
.ocr .brand{display:flex;align-items:center;gap:10px;min-height:40px}
.ocr .brand img{width:34px;height:34px;object-fit:contain}
.ocr .brand b{font:700 18px Poppins,Inter,sans-serif;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ocr .brand b small{display:block;font:400 12px Inter,sans-serif;color:var(--mute);overflow:hidden;text-overflow:ellipsis}
.ocr .sub{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;padding:10px 0 12px;-webkit-overflow-scrolling:touch}
.ocr .sub::-webkit-scrollbar{display:none}
.ocr .sub button{flex:none;white-space:nowrap;background:var(--sage);color:var(--mute);border:1px solid transparent;padding:7px 14px;min-height:36px;font-size:13px;box-shadow:none}
.ocr .sub button.on{background:var(--gold2);color:var(--gold);border-color:#E2C07066}
.ocr .nav{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(14px + env(safe-area-inset-bottom));z-index:7;display:flex;gap:2px;padding:6px;
  background:#1C2B22f2;border:1px solid var(--line);border-radius:31px;box-shadow:0 10px 24px #0007,0 2px 6px #0005;backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);max-width:calc(100vw - 24px)}
.ocr .nav button{background:transparent;color:#B7C7B8;border-radius:24px;min-height:50px;min-width:60px;padding:6px 10px;display:flex;flex-direction:column;align-items:center;gap:2px;font:600 11px Inter,sans-serif;box-shadow:none}
.ocr .nav button svg{width:22px;height:22px;stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.ocr .nav button.on{background:var(--gold2);color:var(--gold)}
.ocr #body{padding-top:16px}
.ocr button{border:0;border-radius:999px;padding:10px 18px;min-height:44px;background:var(--clay);color:#fff;cursor:pointer;font:600 14px Inter,sans-serif;box-shadow:0 3px 0 var(--clayLip);transition:transform .12s,box-shadow .12s,background .15s}
.ocr button:active{transform:translateY(2px);box-shadow:0 1px 0 var(--clayLip)}
.ocr button:focus-visible,.ocr input:focus-visible,.ocr select:focus-visible,.ocr textarea:focus-visible{outline:2px solid var(--gold);outline-offset:2px}
.ocr button.ghost{background:var(--sage);color:var(--ink);box-shadow:0 3px 0 #1A261F}
.ocr button.ghost:active{box-shadow:0 1px 0 #1A261F}
.ocr button.warn{background:#8E3E2A;box-shadow:0 3px 0 #5E2718}
.ocr button.link{background:none;color:var(--gold);padding:4px 6px;min-height:0;box-shadow:none;text-decoration:none;font-weight:600}
.ocr button.icon{background:var(--sage);color:var(--ink);width:40px;min-height:40px;padding:0;box-shadow:none;display:grid;place-items:center}
.ocr button.icon svg{width:20px;height:20px;stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.ocr button[disabled]{opacity:.5;cursor:default}
.ocr .bar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px}
.ocr .card{background:var(--card);border:1px solid var(--line1);border-radius:22px;padding:16px;margin:12px 0;box-shadow:0 6px 18px #0003}
.ocr table{width:100%;border-collapse:collapse;font-size:14px}
.ocr th,.ocr td{text-align:left;padding:10px 8px;border-bottom:1px solid var(--line1);vertical-align:top}
.ocr th{font-size:12px;color:var(--mute);font-weight:600}
@media (max-width:640px){
  .ocr table:not(.keep),.ocr table:not(.keep) tbody,.ocr table:not(.keep) tr,.ocr table:not(.keep) td{display:block;width:100%}
  .ocr table:not(.keep) tr:first-child:has(th){display:none}
  .ocr table:not(.keep) tr{padding:10px 0;border-bottom:1px solid var(--line1)}.ocr table:not(.keep) tr:last-child{border-bottom:0}
  .ocr table:not(.keep) td{border:0;padding:2px 0}.ocr table:not(.keep) td:empty{display:none}
  .ocr td button{margin-top:6px}
  .ocr .nav button{min-width:54px;padding:6px 6px}
}
.ocr .pill{display:inline-block;border-radius:99px;padding:3px 10px;font-size:12px;background:var(--gold2);color:var(--gold);font-weight:600;white-space:nowrap}
.ocr .pill.published{background:#1C3024;color:var(--good)}.ocr .pill.draft{background:#3A3424;color:var(--gold)}.ocr .pill.archived{background:var(--sage);color:var(--mute)}.ocr .pill.in_review{background:#22322F;color:#9CC6D2}
.ocr .note{background:var(--card2);border:1px solid var(--line1);border-radius:16px;padding:12px 14px;font-size:13px;color:var(--mute);margin:10px 0}
.ocr .rows{background:var(--card);border:1px solid var(--line1);border-radius:22px;margin:8px 0;overflow:hidden;box-shadow:0 6px 18px #0003}
.ocr .row{display:flex;align-items:center;gap:12px;padding:12px 16px;border-top:1px solid var(--line1);min-height:56px}
.ocr .row:first-child{border-top:0}.ocr .row .l{flex:1;min-width:0}.ocr .row .l small{display:block;color:var(--mute);font-size:12px}
.ocr .row .v{font:700 18px Poppins,Inter,sans-serif;text-align:right}.ocr .row.warn .v{color:var(--warn)}
.ocr .row.warn .l:before{content:"";display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--warn);margin-right:8px;vertical-align:1px}
.ocr .step{display:flex;align-items:center;border:1px solid var(--line);border-radius:14px;overflow:hidden;background:var(--field);flex:none}
.ocr .step button{background:transparent;color:var(--gold);border-radius:0;min-height:44px;width:44px;padding:0;font-size:22px;box-shadow:none}
.ocr .step button:active{background:var(--sage);transform:none}
.ocr .step input{width:68px;border:0;border-left:1px solid var(--line);border-right:1px solid var(--line);border-radius:0;text-align:center;font:700 16px Inter,sans-serif;padding:10px 4px;min-height:44px;background:transparent}
.ocr .step input.wide{width:130px;font-weight:600;font-size:14px;text-align:left;padding:10px}
.ocr .saved{font-size:12px;color:var(--good);min-width:0}.ocr .saved.bad{color:var(--warn)}
.ocr .sw{position:relative;width:52px;height:30px;flex:none}.ocr .sw input{opacity:0;width:100%;height:100%;margin:0;position:absolute;z-index:1;cursor:pointer;min-height:0}
.ocr .sw i{position:absolute;inset:0;background:var(--faint);border-radius:99px;transition:.15s}.ocr .sw i:after{content:"";position:absolute;left:3px;top:3px;width:24px;height:24px;border-radius:50%;background:var(--ink);transition:.15s}
.ocr .sw input:checked+i{background:var(--clay)}.ocr .sw input:checked+i:after{left:25px;background:#fff}.ocr .sw input:disabled+i{opacity:.5}
.ocr .seg{display:flex;background:var(--field);border:1px solid var(--line);border-radius:14px;overflow:hidden;flex:none;padding:3px;gap:3px}
.ocr .seg button{background:transparent;color:var(--mute);border-radius:11px;padding:7px 12px;min-height:36px;font-size:13px;box-shadow:none}
.ocr .seg button.on{background:var(--sage);color:var(--gold)}
.ocr .tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:10px 0}
.ocr .tile{background:var(--card);border:1px solid var(--line1);border-radius:20px;padding:14px}.ocr .tile b{display:block;font:700 24px Poppins,Inter,sans-serif}
.ocr .tile span{color:var(--mute);font-size:13px}.ocr .tile.warn b{color:var(--warn)}
.ocr label{display:block;font-weight:600;font-size:13px;margin:14px 0 6px;color:var(--mute)}
.ocr input,.ocr select,.ocr textarea{width:100%;border:1px solid var(--line);border-radius:14px;padding:10px 12px;font:15px Inter,sans-serif;background:var(--field);color:var(--ink);min-height:44px}
.ocr input::placeholder,.ocr textarea::placeholder{color:var(--faint)}
.ocr select{appearance:auto}.ocr input:disabled,.ocr select:disabled,.ocr textarea:disabled{opacity:.75}
.ocr textarea{min-height:96px}.ocr .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:0 16px}
.ocr .chips{display:flex;gap:6px;flex-wrap:wrap}.ocr .chips label{font-weight:500;margin:0;display:flex;gap:6px;align-items:center;background:var(--sage);color:var(--ink);border-radius:99px;padding:6px 12px}
.ocr .chips input{width:auto;min-height:0}.ocr .help{color:var(--mute);font-size:13px}.ocr .err{color:var(--warn);font-weight:600}
.ocr .phone{background:#0e1a13;color:#eef1e8;border:1px solid var(--line);border-radius:22px;padding:16px;max-width:340px}
.ocr .phone .c{background:#1f2d24;border-radius:16px;padding:12px}
.ocr .hello{display:flex;align-items:flex-end;gap:12px;margin:4px 0 14px}
.ocr .hello div{flex:1}.ocr .hello h2{margin:0;font-size:24px}.ocr .hello p{margin:2px 0 0;color:var(--mute);font-size:13px}
.ocr .kpis{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.ocr .kpi{all:unset;box-sizing:border-box;cursor:pointer;background:var(--card);border:1px solid var(--line1);border-radius:22px;padding:14px 14px 10px;display:flex;flex-direction:column;gap:2px;min-width:0;box-shadow:0 6px 18px #0003;position:relative}
.ocr .kpi[aria-pressed="true"]{border-color:#E2C07099;background:linear-gradient(180deg,#2A3224 0,var(--card) 70%)}
.ocr .kpi:focus-visible{outline:2px solid var(--gold);outline-offset:2px}
.ocr .kpi .k{font-size:12px;color:var(--mute);font-weight:600;letter-spacing:.02em}
.ocr .kpi .n{font:700 30px/1.1 Poppins,Inter,sans-serif;color:var(--ink)}
.ocr .kpi .d{font-size:12px;font-weight:600;color:var(--mute)}.ocr .kpi .d.up{color:var(--good)}.ocr .kpi .d.down{color:var(--warn)}
.ocr .kpi svg{display:block;width:100%;height:30px;margin-top:6px}
.ocr .kpi .goal{font-size:12px;color:var(--mute);margin-top:4px}.ocr .kpi .goal b{color:var(--gold);font-weight:600}
.ocr .chart{position:relative;touch-action:pan-y}
.ocr .chart svg{display:block;width:100%;overflow:visible}
.ocr .chart .tip{position:absolute;top:0;pointer-events:none;background:var(--bg);border:1px solid var(--line);border-radius:12px;padding:6px 10px;font-size:12px;white-space:nowrap;box-shadow:0 6px 18px #0006;transform:translateX(-50%);display:none}
.ocr .chart .tip b{display:block;font:700 15px Poppins,Inter,sans-serif;color:var(--ink)}
.ocr .chart .tip span{color:var(--mute)}
.ocr .ch-head{display:flex;align-items:flex-start;gap:10px;margin-bottom:6px}
.ocr .ch-head div{flex:1;min-width:0}.ocr .ch-head b{font:700 16px Poppins,Inter,sans-serif}.ocr .ch-head small{display:block;color:var(--mute);font-size:12px}
.ocr .ch-head .big{font:700 22px Poppins,Inter,sans-serif;text-align:right}
.ocr .duo{display:grid;grid-template-columns:1fr;gap:0}
@media (min-width:700px){.ocr .duo{grid-template-columns:1fr 1fr;gap:12px}.ocr .kpis{grid-template-columns:repeat(4,1fr)}}
.ocr .datatable{max-height:260px;overflow:auto;margin-top:10px;border-top:1px solid var(--line1)}
.ocr .datatable table{font-size:13px}.ocr .datatable td,.ocr .datatable th{padding:6px 8px}.ocr .datatable td:not(:first-child),.ocr .datatable th:not(:first-child){text-align:right}
.ocr .sheet{position:fixed;inset:0;z-index:20;background:#0009;display:flex;align-items:flex-end;justify-content:center}
.ocr .sheet>div{width:100%;max-width:520px;background:var(--card);border:1px solid var(--line);border-radius:28px 28px 0 0;padding:20px 18px calc(24px + env(safe-area-inset-bottom));box-shadow:0 -10px 30px #0008}
.ocr .sheet h3{margin-top:0}
.ocr .signin{min-height:80vh;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:10px}
.ocr .signin img{width:96px;height:96px}
.ocr .empty{color:var(--mute);font-size:13px;padding:30px 0;text-align:center}`;

export function mount(el, sb) {
  if (!document.getElementById("ocr-css")) { const s = document.createElement("style"); s.id = "ocr-css"; s.textContent = css; document.head.appendChild(s); }
  el.classList.add("ocr");
  let tab = "overview";
  // role: super_admin (changes everything), editor (adds roads), viewer (sees only). uid: the signed-in account.
  let role = null, uid = null, contributorsPublish = false, checker = false;
  const isSuper = () => role === "super_admin";
  // What the screen allows right now: "full", "view" (nothing to change) or "view+new" (an editor's road list).
  let mode = "view";
  const NAV = "#back,#history,#close,#out,#new,#dup,#showtable,#allnums,[data-id],[data-open],[data-show],[data-t],[data-sr],[data-review],[data-metric],[data-days]";
  const FILTERS = "#q,#st,#day,#tp,#bare,#opp";
  const lock = () => {
    if (mode === "full") return;
    el.querySelectorAll("#body button").forEach((b) => { if (!b.matches(NAV) || (b.id === "new" && mode !== "view+new")) b.style.display = "none"; });
    el.querySelectorAll("#body input,#body select,#body textarea").forEach((i) => { if (!i.matches(FILTERS)) i.disabled = true; });
  };
  new MutationObserver(lock).observe(el, { childList: true, subtree: true });
  start();

  async function start() {
    el.innerHTML = `<div class="signin"><img src="assets/wizard.png" alt=""><p class="help">Checking your sign-in…</p></div>`;
    const { data: { session } } = await sb.auth.getSession();
    if (!session) {
      el.innerHTML = `<div class="signin"><img src="assets/wizard.png" alt=""><h1>Olio control room</h1><p class="help">See how Olio is doing. Sign in with your Olio Google account.</p><button id="in">Sign in with Google</button></div>`;
      el.querySelector("#in").onclick = () => sb.auth.signInWithOAuth({ provider: "google", options: { redirectTo: location.href.split("#")[0] } });
      return;
    }
    uid = session.user.id;
    const { data: me, error: meErr } = await sb.rpc("my_staff_role");
    if (meErr) {
      // Before the roles change is in the database: the old check (every admin is a super admin).
      const { data: ok } = await sb.rpc("is_admin");
      role = ok ? "super_admin" : null;
      const { data: c } = await sb.rpc("is_proof_reviewer"); checker = !!c;
      tab = "home_card";
    } else { role = me.role || null; checker = !!me.checker; contributorsPublish = !!me.contributors_publish; }
    if (!role) {
      // Checkers who are not on the team list (seniors) get the Proof tab only.
      if (checker) { tab = "proof"; shell(session.user.email, true); return; }
      el.innerHTML = `<div class="signin"><img src="assets/wizard.png" alt=""><h1>Olio control room</h1><p>This account (${esc(session.user.email)}) is not on the Olio team list yet. Ask the super admin to add it in the Team tab, then sign in again.</p><button class="ghost" id="out">Sign out</button></div>`;
      el.querySelector("#out").onclick = async () => { await sb.auth.signOut(); start(); };
      return;
    }
    shell(session.user.email);
  }

  // Navigation: a few sections in one scrolling row, and the pages of the open section in a second row.
  // Built for a phone first: one line each, sticky at the top.
  const SECTIONS = () => [
    ["home", "Home", [["overview", "Overview"]]],
    ["numbers", "Numbers", [["numbers", "Limits and prices"]]],
    ["roads", "Roads", [["senior_roads", "Senior roads"], ["road_template", "Ready and partner roads"], ["flashcards", "Flashcard decks"], ["arena", "Arena"]]],
    ["content", "Content", [["home_card", "Home cards"], ["radar", "Deadline Radar"], ["notification", "Notifications"], ["wizard_note", "Wizard notes"], ["brief", "Brief"]]],
    ["more", "More", [["health", "Health"], ...(isSuper() || checker ? [["proof", "Proof"]] : []), ["ai", "AI settings"], ["questions", "Wizard questions"], ...(isSuper() ? [["team", "Team"]] : [])]],
  ];
  const sectionOf = (t) => (SECTIONS().find(([, , pages]) => pages.some(([k]) => k === t)) || SECTIONS()[0]);

  const ICONS = {
    home: '<svg viewBox="0 0 24 24"><path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v9.5h13V10"/><path d="M10 19.5v-5h4v5"/></svg>',
    numbers: '<svg viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>',
    roads: '<svg viewBox="0 0 24 24"><path d="M6 20c0-5 12-4 12-9 0-3-3-4-6-4"/><circle cx="6" cy="20" r="1.5"/><path d="M12 3.5 15 7l-3 3.5"/></svg>',
    content: '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8 9h8M8 13h8M8 17h5"/></svg>',
    more: '<svg viewBox="0 0 24 24"><circle cx="6" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="18" cy="12" r="1.3"/></svg>',
    out: '<svg viewBox="0 0 24 24"><path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/><path d="M10 16l-4-4 4-4M6 12h10"/></svg>',
  };

  function shell(email, checkerOnly = false) {
    const roleName = { super_admin: "Super admin", editor: "Adds roads", viewer: "View only" }[role] || "Checker";
    el.innerHTML = `<div class="top"><div class="brand"><img src="assets/wizard.png" alt=""><b>Olio control room<small>${esc(email)}</small></b><span class="pill">${esc(roleName)}</span><button class="icon" id="out" aria-label="Sign out" title="Sign out">${ICONS.out}</button></div>
      <div class="sub"></div></div><div id="body"></div>${checkerOnly ? "" : `<nav class="nav" aria-label="Sections"></nav>`}`;
    el.querySelector("#out").onclick = async () => { await sb.auth.signOut(); start(); };
    if (!checkerOnly) navDraw(); else el.querySelector(".sub").style.display = "none";
    draw();
  }

  function navDraw() {
    const nav = el.querySelector(".nav"), sub = el.querySelector(".top .sub");
    if (!nav || !sub) return;
    const [cur, , pages] = sectionOf(tab);
    nav.innerHTML = SECTIONS().map(([k, l, ps]) => `<button data-sec="${k}" data-first="${ps[0][0]}" class="${k === cur ? "on" : ""}" aria-current="${k === cur ? "page" : "false"}">${ICONS[k] || ""}<span>${esc(l)}</span></button>`).join("");
    sub.innerHTML = pages.length > 1 ? pages.map(([k, l]) => `<button data-t="${k}" class="${k === tab ? "on" : ""}">${esc(l)}</button>`).join("") : "";
    sub.style.display = pages.length > 1 ? "flex" : "none";
    nav.querySelectorAll("button").forEach((b) => (b.onclick = () => go(b.dataset.first)));
    sub.querySelectorAll("button").forEach((b) => (b.onclick = () => go(b.dataset.t)));
    const on = sub.querySelector(".on"); if (on && on.scrollIntoView) on.scrollIntoView({ block: "nearest", inline: "center" });
  }

  function go(t) { tab = t; navDraw(); draw(); window.scrollTo && window.scrollTo(0, 0); }

  function draw() {
    // The super admin changes everything; checkers work the Proof tab; an editor's road lists offer "New".
    mode = isSuper() || tab === "proof" ? "full" : (tab === "road_template" || tab === "senior_roads") && role === "editor" ? "view+new" : "view";
    if (tab === "overview") return overview();
    if (tab === "numbers") return numbers();
    if (tab === "senior_roads") return seniorRoads();
    if (tab === "team") return team();
    if (tab === "ai") return aiSettings();
    if (tab === "questions") { body().innerHTML = `<h2>Wizard questions</h2>`; return appSettings(true); }
    if (tab === "health") return health();
    if (tab === "brief") return brief();
    if (tab === "proof") return proof();
    list(tab);
  }

  const body = () => el.querySelector("#body");

  // "Fill from a post" (30 Dec 2026): paste a post the team found (a Facebook page or group post copied by hand, a club's
  // notice, a mail) and its link. The radar-pick function reads it with the AI and fills a new Radar deadline for you to
  // check. It only fills the form: nothing is saved until you press Save or Publish. Words that give the date must be
  // in the text you paste, so a wrong date is caught before it reaches students.
  function fromPost() {
    body().innerHTML = `<div class="bar"><button class="ghost" id="back">Back</button><h2 style="flex:1">Fill a Radar deadline from a post</h2></div>
      <div class="card"><p class="help">Paste the whole post, with its closing date, and the link students should open. Check every field before you publish.</p>
        <label for="fp_text">Post text *</label><textarea id="fp_text" rows="9" maxlength="6000"></textarea>
        <label for="fp_link">Link *</label><input id="fp_link" type="url" placeholder="https://">
        <p class="err" id="fp_err"></p><div class="bar"><button id="fp_go">Fill the form</button></div></div>`;
    const $ = (q) => body().querySelector(q);
    $("#back").onclick = () => list("radar");
    $("#fp_go").onclick = async () => {
      const text = $("#fp_text").value.trim(), link = $("#fp_link").value.trim();
      if (text.length < 20 || !/^https:\/\//.test(link)) { $("#fp_err").textContent = "Paste the post and a link that starts with https://"; return; }
      $("#fp_go").disabled = true; $("#fp_err").textContent = "Reading the post…";
      try {
        const { data: out, error: fe } = await sb.functions.invoke("radar-pick", { body: { paste: { text, link } } });
        if (fe || !out) throw fe || new Error("no answer");
        const why = { not_an_opportunity: "It doesn't read as an open call to apply.", not_open_to_bangladesh: "It doesn't say students in Bangladesh can apply.", not_for_students: "It isn't for students or new graduates.",
          quote_not_on_page: "The AI couldn't point to the closing date in the post.", date_not_in_quote: "The closing date didn't match the post's words.",
          date_out_of_range: "The closing date is in the past or too far ahead.", link: "The link must start with https://" };
        if (!out.ok) { $("#fp_go").disabled = false; $("#fp_err").textContent = (why[out.why] || "Couldn't fill it.") + " You can still add it by hand with New Radar deadline."; return; }
        form("radar", null, { ...out.row, status: "draft" });
      } catch (e) { $("#fp_go").disabled = false; $("#fp_err").textContent = "The AI didn't answer. Try again, or add it by hand."; }
    };
  }

  async function list(kind) {
    const K = KINDS[kind];
    mode = isSuper() ? "full" : kind === "road_template" && role === "editor" ? "view+new" : "view";
    body().innerHTML = "<p>Loading…</p>";
    const { data, error } = await sb.from("catalog_items").select("id,title,status,starts_on,ends_on,deadline_at,priority,version,updated_at,audience,tags,created_by,source,partner_name")
      .eq("kind", kind).neq("status", "archived").order("updated_at", { ascending: false }).limit(500);
    if (error) { body().innerHTML = `<p class="err">Could not load: ${esc(error.message)}</p>`; return; }
    body().innerHTML = `<div class="bar"><h2 style="flex:1">${esc(K.label)}</h2>${K.bulk ? `<button class="ghost" id="many">Add many</button>` : ""}${kind === "radar" && isSuper() ? `<button class="ghost" id="frompost">Fill from a post</button>` : ""}<button id="new">New ${esc(K.one.toLowerCase())}</button></div>
      <p class="help">${esc(K.help)}</p>
      <div class="bar"><input id="q" placeholder="Search titles and tags" style="flex:1;min-width:180px">
        <select id="st" style="max-width:180px"><option value="">Drafts and published</option><option value="draft">Drafts only</option><option value="in_review">Waiting for review</option><option value="published">Published only</option></select></div>
      ${role === "editor" && kind === "road_template" ? `<p class="note">You can add ready roads and partner roads. ${contributorsPublish ? "Yours go live when you publish them." : "Yours go to the super admin for review and go live once published."} You can change your own roads until they go live.</p>` : ""}
      ${role !== "super_admin" && !(role === "editor" && kind === "road_template") ? `<p class="note">View only. Only the super admin changes this.</p>` : ""}
      <div class="bar" id="sel" style="display:none"><span class="help" id="seln"></span><button id="pubsel">Publish selected</button><button class="ghost" id="unpubsel">Unpublish selected</button><button class="warn" id="archsel">Archive selected</button></div>
      <div class="card" id="tbl"></div>`;
    const draw = () => {
      const q = body().querySelector("#q").value.trim().toLowerCase(), st = body().querySelector("#st").value;
      const rows = data.filter((r) => (!st || r.status === st) && (!q || (r.title + " " + (r.tags || []).join(" ")).toLowerCase().includes(q)));
      body().querySelector("#tbl").innerHTML = rows.length ? `<table><tr><th><input type="checkbox" id="all" aria-label="Select all"></th><th>Title</th><th>Status</th><th>Dates</th><th>Who sees it</th><th>Version</th><th></th></tr>${rows.map((r) => `<tr><td><input type="checkbox" data-pick="${esc(r.id)}" aria-label="Select"></td><td><b>${esc(r.title)}</b>${r.source === "partner" ? ` <span class="help">· ${esc(r.partner_name || "partner")}</span>` : ""}${r.created_by && r.created_by === uid && !isSuper() ? ` <span class="pill">yours</span>` : ""}<div class="help">${esc((r.tags || []).join(", "))}</div></td>
      <td><span class="pill ${esc(r.status)}">${esc(statusName(r.status))}</span></td>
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
    if (body().querySelector("#frompost")) body().querySelector("#frompost").onclick = () => fromPost();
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

  // Whether this account can change this item: the super admin always; an editor only their own ready or partner
  // road, before it goes live (or always, when contributors may publish). The database checks the same.
  function canEdit(kind, row) {
    if (isSuper()) return true;
    if (role !== "editor" || kind !== "road_template") return false;
    return !row || (row.created_by === uid && (row.status === "draft" || row.status === "in_review" || contributorsPublish));
  }

  function form(kind, row, seed) {
    const editable = canEdit(kind, row);
    mode = editable ? "full" : "view";
    const goLive = isSuper() || contributorsPublish;
    const K = KINDS[kind], r = row || { status: "draft", starts_on: today(), payload: {}, audience: {}, tags: [], priority: 0, source: "olio", ...(seed || {}) };
    const p = r.payload || {}, a = r.audience || {};
    body().innerHTML = `<div class="bar"><button class="ghost" id="back">Back</button><h2 style="flex:1">${!editable ? "" : row ? "Edit " : "New "}${esc(editable ? K.one.toLowerCase() : K.one)}</h2>${row ? `<span class="pill ${esc(r.status)}">${esc(statusName(r.status))} · v${r.version}</span>` : ""}</div>
      ${!editable ? `<p class="note">View only. ${role === "editor" && kind === "road_template" ? "You can change only your own roads, before they go live." : "Only the super admin changes this."}</p>` : ""}
      ${isSuper() && r.status === "in_review" ? `<p class="note">Sent for review by a team member. Publish it, or send it back to draft.</p>` : ""}
      <div class="card"><div class="grid">
        <div><label for="c_title">Title (English) *</label><input id="c_title" maxlength="90" value="${esc(r.title)}"></div>
        <div><label for="c_title_bn">Title (Bangla)</label><input id="c_title_bn" maxlength="110" value="${esc(r.title_bn)}"></div>
      </div>
      ${K.fields.map((f) => fieldHtml(f, f.key === "ask_lines" && !(p.ask_lines || []).length && p.ask ? linesToItems(askToLines(p.ask), ASK_PARTS) : f.key === "ask_lines_bn" && !(p.ask_lines_bn || []).length && p.ask ? linesToItems(askToLinesBn(p.ask), ASK_PARTS_BN) : f.key === "ask_hello" && !p.ask_hello && p.ask ? p.ask.hello || "" : f.key === "ask_hello_bn" && !p.ask_hello_bn && p.ask ? p.ask.hello_bn || "" : p[f.key])).join("")}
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
        ${goLive ? `<button id="publish">${r.status === "published" ? "Save and keep published" : "Publish"}</button>` : `<button id="review">${r.status === "in_review" ? "Save, still waiting for review" : "Send for review"}</button>`}
        ${row && (r.status === "published" || (isSuper() && r.status === "in_review")) ? `<button class="ghost" id="unpub">${r.status === "in_review" ? "Back to draft" : "Unpublish"}</button>` : ""}
        ${row ? `${editable || canEdit(kind, null) ? `<button class="ghost" id="dup">Duplicate</button>` : ""}${isSuper() ? `<button class="warn" id="archive">Archive</button>` : ""}<button class="ghost" id="history">History</button>` : ""}
      </div><div id="hist"></div>`;
    const $ = (s) => body().querySelector(s);
    $("#back").onclick = () => list(kind);
    // A variation: the same item as a new draft, to change a few things (another audience, another date).
    if ($("#dup")) $("#dup").onclick = () => { const v = read(); form(kind, null, { ...v, title: v.title + " (copy)", status: "draft", starts_on: today() }); };
    let scriptError = "", askError = "";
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
      // The Wizard's start questions: the lines become the "ask" the app reads; the lines are kept to edit later.
      if (kind === "road_template") { const c = compileAsk(payload.ask_lines, payload.ask_lines_bn, payload.ask_hello, payload.ask_hello_bn); askError = c.error; if (c.ask) payload.ask = c.ask; }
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
          if (bad >= 0 && !(f.kinds && String(x[bad].kind).toLowerCase() === "use" && x[bad].title && need.every((k) => k === "done_when" || x[bad][k]))) return f.need ? `Line ${bad + 1} of "${f.label.split(":")[0]}" needs ${need.join(", ")}.` : "Every card needs a front and a back.";
          if (f.kinds) { const k = x.findIndex((c) => !f.kinds.includes(String(c.kind).toLowerCase())); if (k >= 0) return `Line ${k + 1}: the kind must be ${f.kinds.join(", ")}.`; x.forEach((c) => (c.kind = String(c.kind).toLowerCase())); }
          if (x.some((c) => c.link && !/^https:\/\//.test(c.link))) return "Step links must start with https://";
          if (f.kinds) {
            const c = x.findIndex((c) => c.kind === "compare" && !c.extra); if (c >= 0) return `Line ${c + 1}: a compare step needs what the senior did (the last part).`;
            const ls = x.findIndex((c) => c.kind === "lesson" && !c.extra); if (ls >= 0) return `Line ${ls + 1}: a lesson needs its text (the last part).`;
            const fc = x.findIndex((c) => c.kind === "flashcards" && !c.extra); if (fc >= 0) return `Line ${fc + 1}: a flashcards step needs a deck's title (the last part).`;
            const sp = x.findIndex((c) => c.kind === "speak" && !c.task); if (sp >= 0) return `Line ${sp + 1}: a speak step needs what to say (the task part).`;
            const pr = x.findIndex((c) => c.kind === "proof" && !c.task); if (pr >= 0) return `Line ${pr + 1}: a proof step needs the real task (the task part).`;
            const us = x.findIndex((c) => c.kind === "use" && !/^.+#\s*\d+\s*$/.test(c.title || "")); if (us >= 0) return `Line ${us + 1}: a use step names another road and its step, like  first-experience #2`;
            const sw = x.findIndex((c) => c.show_when && !String(c.show_when).split(";").map((y) => y.trim()).filter(Boolean).every((y) => y.toLowerCase() === "usual" || /^[a-z0-9_-]+\s*=\s*[^=]+$/i.test(y))); if (sw >= 0) return `Line ${sw + 1}: show when is key=answer,answer; key2=answer (and usual for students who skip).`;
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
      if (kind === "road_template" && askError) return askError;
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
      $("#err").textContent = status === "published" ? "Published. Phones get it on their next open." : status === "in_review" ? "Sent for review. Students see it once the super admin publishes it." : "Saved as draft. Students don't see drafts.";
    };
    $("#save").onclick = () => save(row && r.status === "published" ? "published" : row && r.status === "in_review" && !isSuper() ? "in_review" : "draft");
    if ($("#publish")) $("#publish").onclick = () => save("published");
    if ($("#review")) $("#review").onclick = () => save("in_review");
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

  // Overview: how the app stands, for everyone on the team list (counts only, from control_room_overview()).
  // The super admin also gets the key limits right here, to change with a tap.
  // ---- Charts, drawn as plain SVG (no library). One series per chart in Olio gold; a goal is a dashed line in the
  // muted ink with its name and number. Tap or drag on a chart to read any day.
  const fmtDay = (d, long) => new Date(d + "T00:00:00Z").toLocaleDateString("en-GB", long ? { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" } : { day: "numeric", month: "short", timeZone: "UTC" });
  const niceMax = (v) => { if (v <= 4) return 4; const p = Math.pow(10, Math.floor(Math.log10(v))); return [1, 2, 2.5, 5, 10].find((m) => m * p >= v) * p; };
  const fmtN = (v) => (v == null ? "–" : Number(v).toLocaleString("en-US", { maximumFractionDigits: 1 }));
  const NS = "http://www.w3.org/2000/svg";

  function spark(rows, key) {
    const v = rows.map((r) => +r[key] || 0), W = 120, H = 30, top = Math.max(1, ...v);
    if (v.length < 2) return "";
    const pts = v.map((y, i) => `${(i * W / (v.length - 1)).toFixed(1)},${(H - 3 - (H - 6) * y / top).toFixed(1)}`).join(" ");
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="#E2C070" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>`;
  }

  function chart(box, rows, key, { type = "line", goal = null, label = "", height = 190 } = {}) {
    const W = Math.max(260, Math.round(box.clientWidth || 320)), H = height, L = 30, R = 10, T = 14, B = 24, n = rows.length;
    const vals = rows.map((r) => +r[key] || 0), top = niceMax(Math.max(1, ...vals, goal || 0));
    const band = (W - L - R) / n;
    const x = type === "bar" ? (i) => L + band * (i + 0.5) : (i) => L + (n === 1 ? (W - L - R) / 2 : i * (W - L - R) / (n - 1));
    const y = (v) => T + (H - T - B) * (1 - v / top);
    let s = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${esc(label)}">`;
    for (const g of [0, top / 2, top]) s += `<line x1="${L}" x2="${W - R}" y1="${y(g)}" y2="${y(g)}" stroke="#2C3F33" stroke-width="1"/><text x="${L - 6}" y="${y(g) + 4}" text-anchor="end" font-size="11" fill="#A9B8AC">${fmtN(g)}</text>`;
    const ticks = n > 2 ? [0, Math.floor((n - 1) / 2), n - 1] : [...Array(n).keys()];
    for (const i of ticks) s += `<text x="${x(i)}" y="${H - 6}" text-anchor="${i === 0 && type !== "bar" ? "start" : i === n - 1 && type !== "bar" ? "end" : "middle"}" font-size="11" fill="#A9B8AC">${esc(fmtDay(rows[i].d))}</text>`;
    if (type === "bar") {
      const bw = Math.max(2, Math.min(24, band - 2));
      rows.forEach((r, i) => {
        const v = vals[i]; if (!v) return;
        const h = Math.max(2, y(0) - y(v)), x0 = x(i) - bw / 2, rr = Math.min(4, bw / 2, h);
        s += `<path d="M${x0},${y(0)} v${-(h - rr)} q0,${-rr} ${rr},${-rr} h${bw - 2 * rr} q${rr},0 ${rr},${rr} v${h - rr} z" fill="#E2C070"/>`;
      });
    } else {
      const pts = vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
      s += `<path d="M${x(0)},${y(0)} L${pts.join(" L")} L${x(n - 1)},${y(0)} Z" fill="#E2C070" fill-opacity="0.1"/>`;
      s += `<polyline points="${pts.join(" ")}" fill="none" stroke="#E2C070" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
    }
    if (goal) s += `<line x1="${L}" x2="${W - R}" y1="${y(goal)}" y2="${y(goal)}" stroke="#A9B8AC" stroke-width="1.5" stroke-dasharray="6 4"/><text x="${W - R}" y="${y(goal) - 6}" text-anchor="end" font-size="11" font-weight="600" fill="#A9B8AC">Goal ${fmtN(goal)}</text>`;
    if (type !== "bar" && n) s += `<circle cx="${x(n - 1)}" cy="${y(vals[n - 1])}" r="4.5" fill="#E2C070" stroke="#1F2D24" stroke-width="2"/><text x="${x(n - 1) - 8}" y="${y(vals[n - 1]) - 9}" text-anchor="end" font-size="12" font-weight="700" fill="#EEF1E8">${fmtN(vals[n - 1])}</text>`;
    s += `<line class="guide" x1="0" x2="0" y1="${T}" y2="${y(0)}" stroke="#EEF1E8" stroke-opacity=".35" stroke-width="1" visibility="hidden"/><circle class="hot" r="5" fill="#E2C070" stroke="#1F2D24" stroke-width="2" visibility="hidden"/>`;
    s += `<rect class="hit" x="${L}" y="0" width="${W - L - R}" height="${H}" fill="transparent"/></svg><div class="tip"></div>`;
    box.classList.add("chart"); box.innerHTML = s;
    const svg = box.querySelector("svg"), tip = box.querySelector(".tip"), guide = svg.querySelector(".guide"), hot = svg.querySelector(".hot");
    const at = (ev) => {
      const r = svg.getBoundingClientRect(), px = (ev.clientX - r.left) * (W / (r.width || W));
      const i = Math.max(0, Math.min(n - 1, type === "bar" ? Math.floor((px - L) / band) : Math.round((px - L) / ((W - L - R) / Math.max(1, n - 1)))));
      guide.setAttribute("x1", x(i)); guide.setAttribute("x2", x(i)); guide.setAttribute("visibility", "visible");
      if (type !== "bar") { hot.setAttribute("cx", x(i)); hot.setAttribute("cy", y(vals[i])); hot.setAttribute("visibility", "visible"); }
      tip.innerHTML = `<b>${fmtN(vals[i])}</b><span>${esc(fmtDay(rows[i].d, true))}${goal ? ` · goal ${fmtN(goal)}` : ""}</span>`;
      tip.style.display = "block"; tip.style.left = Math.max(60, Math.min((r.width || W) - 60, x(i) * (r.width || W) / W)) + "px";
    };
    const hide = () => { tip.style.display = "none"; guide.setAttribute("visibility", "hidden"); hot.setAttribute("visibility", "hidden"); };
    const hit = svg.querySelector(".hit");
    hit.addEventListener("pointermove", at); hit.addEventListener("pointerdown", at); hit.addEventListener("pointerleave", hide);
  }

  function dataTable(rows, cols) {
    return `<div class="datatable"><table class="keep"><tr><th>Day</th>${cols.map(([, l]) => `<th>${esc(l)}</th>`).join("")}</tr>${rows.slice().reverse().map((r) => `<tr><td>${esc(fmtDay(r.d, true))}</td>${cols.map(([k]) => `<td>${fmtN(r[k])}</td>`).join("")}</tr>`).join("")}</table></div>`;
  }

  // Goals the super admin sets for the headline numbers; everyone sees them on the charts. Kept in app_config.
  const METRICS = {
    dau: { k: "Today", title: "Daily active", sub: "Students who used Olio each day", prev: "dau_prev", vs: "yesterday" },
    wau: { k: "This week", title: "Weekly active", sub: "Students who used Olio in the 7 days up to each day", prev: "wau_prev", vs: "last week" },
    mau: { k: "This month", title: "Monthly active", sub: "Students who used Olio in the 30 days up to each day", prev: "mau_prev", vs: "the month before" },
    students: { k: "Students", title: "Students", sub: "Accounts made, team left out", prev: null },
  };
  let range = 30, metric = "dau";

  function goalSheet(key, goals, done) {
    const m = METRICS[key], box = document.createElement("div");
    box.className = "sheet";
    box.innerHTML = `<div role="dialog" aria-label="Goal for ${esc(m.title)}"><h3>Goal for ${esc(m.title.toLowerCase())}</h3><p class="help">The goal shows as a dashed line on the chart, for everyone who opens the control room.</p><div class="rows"></div><div class="bar" style="justify-content:flex-end;margin-top:14px"><button class="ghost" id="g_close">Done</button></div></div>`;
    box.querySelector(".rows").append(numRow({ label: m.title, sub: "Leave empty for no goal", value: goals[key], min: 1, max: 1000000, empty: "no goal", base: 10,
      save: async (v) => { const next = { ...goals }; if (v === null || v === "") delete next[key]; else next[key] = v; const e = await saveConfig("control_room_goals")(Object.keys(next).length ? next : null); if (!e) Object.assign(goals, { [key]: v }); if (!e && (v === null || v === "")) delete goals[key]; return e; } }));
    const close = () => { box.remove(); done(); };
    box.querySelector("#g_close").onclick = close;
    box.addEventListener("click", (ev) => { if (ev.target === box) close(); });
    el.appendChild(box);
  }

  async function overview() {
    body().innerHTML = "<p class='help'>Loading…</p>";
    const [{ data: o, error }, { data: M, error: mErr }, { data: gRow }] = await Promise.all([
      sb.rpc("control_room_overview"), sb.rpc("control_room_metrics", { p_days: range }),
      sb.from("app_config").select("value").eq("key", "control_room_goals").maybeSingle(),
    ]);
    if (error) { body().innerHTML = `<p class="err">Could not load: ${esc(error.message)}</p>`; return; }
    const goals = { ...((gRow && gRow.value) || {}) };
    const c = o.content || {}, k = (kind, st) => ((c[kind] || {})[st] || 0);
    const sr = o.senior_roads || {};
    const aiOff = Object.entries(o.ai_on || {}).filter(([, on]) => !on).map(([j]) => (Object.fromEntries(JOBS)[j] || j));
    const row = (label, v, sub, warn) => `<div class="row${warn && v ? " warn" : ""}"><div class="l">${esc(label)}${sub ? `<small>${esc(sub)}</small>` : ""}</div><div class="v">${esc(v ?? 0)}</div></div>`;
    const attention = [
      o.waiting_review ? row("Roads waiting for review", o.waiting_review, isSuper() ? "Listed below" : "The super admin publishes them", true) : "",
      o.proof_waiting ? row("Proofs waiting for a check", o.proof_waiting, "In More, Proof", true) : "",
      o.alerts_7d ? row("Alerts in the last 7 days", o.alerts_7d, "In More, Health", true) : "",
      aiOff.length ? `<div class="row warn"><div class="l">AI switched off<small>${esc(aiOff.join(", "))}</small></div></div>` : "",
    ].join("");
    const when = new Date(o.at).toLocaleString("en-GB", { timeZone: "Asia/Dhaka", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
    const S = (M && M.series) || [];
    const delta = (key) => {
      const m = METRICS[key]; if (!M) return "";
      if (!m.prev) return M.new_period != null ? `<span class="d up">+${fmtN(M.new_period)} in ${range} days</span>` : "";
      const d = (M[key] || 0) - (M[m.prev] || 0);
      return `<span class="d ${d > 0 ? "up" : d < 0 ? "down" : ""}">${d > 0 ? "▲" : d < 0 ? "▼" : "•"} ${fmtN(Math.abs(d))} vs ${esc(m.vs)}</span>`;
    };
    const kpi = (key) => {
      const m = METRICS[key], v = M ? M[key] : key === "dau" ? o.active_today : key === "wau" ? o.active_7d : key === "students" ? o.students : null, g = goals[key];
      return `<button class="kpi" data-metric="${key}" aria-pressed="${key === metric}"><span class="k">${esc(m.k)}</span><span class="n">${fmtN(v)}</span>${delta(key)}${spark(S, key)}
        ${g ? `<span class="goal">Goal <b>${fmtN(g)}</b> · ${Math.round((v || 0) * 100 / g)}%</span>` : isSuper() ? `<span class="goal">No goal yet</span>` : ""}</button>`;
    };
    const stick = M && M.mau ? Math.round(100 * (S.slice(-7).reduce((a, r) => a + (r.dau || 0), 0) / Math.max(1, Math.min(7, S.length))) / M.mau) : null;
    const total = (key) => S.reduce((a, r) => a + (+r[key] || 0), 0);
    const small = (key, title, sub) => `<div class="card"><div class="ch-head"><div><b>${esc(title)}</b><small>${esc(sub)}</small></div><div class="big">${fmtN(total(key))}</div></div><div data-chart="${key}"></div></div>`;

    body().innerHTML = `<div class="hello"><div><h2>How Olio is doing</h2><p>${esc(when)}, Dhaka time</p></div>
        <div class="seg" id="range">${[7, 30, 90].map((d) => `<button data-days="${d}" class="${d === range ? "on" : ""}">${d}d</button>`).join("")}</div></div>
      <div class="kpis">${["dau", "wau", "mau", "students"].map(kpi).join("")}</div>
      ${M ? `<div class="card" id="main"><div class="ch-head"><div><b>${esc(METRICS[metric].title)}</b><small>${esc(METRICS[metric].sub)}</small></div>
          ${isSuper() ? `<button class="link" id="setgoal">${goals[metric] ? "Change goal" : "Set goal"}</button>` : ""}</div>
          <div id="mainchart"></div>
          <div class="bar" style="margin:8px 0 0"><span class="help" style="flex:1">${stick != null ? `Stickiness ${stick}%: an average day this week had ${stick}% of this month's active students.` : ""}</span><button class="link" id="showtable">Show numbers</button></div>
          <div id="maintable"></div></div>
        <div class="duo">${small("new_students", "New students", `Accounts made in ${range} days`)}${small("roads_started", "Roads started", `In ${range} days`)}
          ${small("steps_done", "Steps checked", `Proofs passed in ${range} days`)}${small("ai_calls", "AI calls", `Wizard, grading and road building in ${range} days`)}</div>`
        : `<div class="note">The charts start once the latest database update is in. ${esc(mErr ? "" : "")}</div>`}
      ${attention ? `<h3>Needs attention</h3><div class="rows">${attention}</div>` : ""}
      <div id="queue"></div>
      <div id="keynums"></div>
      <h3>This week</h3><div class="rows">
        ${row("New students", o.new_7d)}${row("Guests without an account", M && M.guests != null ? M.guests : o.guests)}${row("On Plus", o.plus)}
        ${row("Steps checked", o.steps_7d)}${row("Roads finished", o.roads_finished_7d)}${row("AI calls today", o.ai_today)}</div>
      <h3>Roads live</h3><div class="rows">
        ${row("Senior roads", sr.published, sr.draft ? `${sr.draft} in draft` : "")}${row("Ready roads", o.ready_roads)}${row("Partner roads", o.partner_roads)}
        ${row("Road templates in draft", k("road_template", "draft"))}</div>
      <h3>Other content live</h3><div class="rows">
        ${row("Home cards", k("home_card", "published"))}${row("Radar deadlines", k("radar", "published"))}${row("Flashcard decks", k("flashcards", "published"))}
        ${row("Arena scenarios", k("arena", "published"))}${row("Wizard notes", k("wizard_note", "published"))}${row("Notifications", k("notification", "published"))}</div>
      <p class="help">A student counts as active on a day when they open Olio signed in, move a road, send a proof, talk to the Wizard or keep an ember day. Guests count too. Team accounts are left out of every number.</p>`;
    const B = body();
    B.querySelectorAll("#range button").forEach((b) => (b.onclick = () => { range = +b.dataset.days; overview(); }));
    if (M) {
      const drawMain = () => chart(B.querySelector("#mainchart"), S, metric, { goal: goals[metric], label: METRICS[metric].title });
      drawMain();
      B.querySelectorAll("[data-chart]").forEach((d) => chart(d, S, d.dataset.chart, { type: "bar", height: 140, label: d.dataset.chart }));
      B.querySelectorAll(".kpi").forEach((b) => (b.onclick = () => { metric = b.dataset.metric; overview(); }));
      B.querySelector("#showtable").onclick = (ev) => {
        const t = B.querySelector("#maintable"), open = !t.innerHTML;
        t.innerHTML = open ? dataTable(S, [["dau", "Daily"], ["wau", "Weekly"], ["mau", "Monthly"], ["new_students", "New"]]) : "";
        ev.target.textContent = open ? "Hide numbers" : "Show numbers";
      };
      const sg = B.querySelector("#setgoal"); if (sg) sg.onclick = () => goalSheet(metric, goals, () => overview());
      let t; window.onresize = () => { clearTimeout(t); t = setTimeout(() => { if (tab === "overview" && B.querySelector("#mainchart")) { drawMain(); B.querySelectorAll("[data-chart]").forEach((d) => chart(d, S, d.dataset.chart, { type: "bar", height: 140 })); } }, 200); };
    }
    if (isSuper()) keyNumbers(B.querySelector("#keynums"));
    if (!isSuper() || !o.waiting_review) return;
    const [{ data: cat }, { data: sen }] = await Promise.all([
      sb.from("catalog_items").select("id,kind,title,source,partner_name,updated_at").eq("status", "in_review").order("updated_at"),
      sb.rpc("staff_senior_roads_list"),
    ]);
    const waiting = [...(cat || []).map((x) => ({ ...x, what: x.source === "partner" ? `Partner road · ${x.partner_name || ""}` : "Ready road" })),
      ...(sen || []).filter((x) => x.submitted_at && x.status === "draft").map((x) => ({ id: x.id, kind: "senior", title: x.headline, what: `Senior road · ${x.full_name}`, updated_at: x.updated_at }))];
    B.querySelector("#queue").innerHTML = `<h3>Waiting for your review</h3><div class="rows">${waiting.map((x) => `<div class="row"><div class="l"><b>${esc(x.title)}</b><small>${esc(x.what)} · ${esc(new Date(x.updated_at).toLocaleDateString("en-GB"))}</small></div><button class="ghost" data-review="${esc(x.kind)}|${esc(x.id)}">Open</button></div>`).join("")}</div>`;
    B.querySelectorAll("[data-review]").forEach((b) => (b.onclick = async () => {
      const [kind, id] = b.dataset.review.split("|");
      if (kind === "senior") { tab = "senior_roads"; navDraw(); return seniorRoads(id); }
      const { data: r, error: e } = await sb.from("catalog_items").select("*").eq("id", id).single();
      if (e) return alert("Could not open: " + e.message);
      tab = kind; navDraw(); form(kind, r);
    }));
  }

  // ---- Numbers you change in place. Each box saves by itself a moment after you stop typing or tap - / +,
  // shows "Saved", and offers Undo. Only the super admin can change them; the database refuses anyone else.
  const PLAN_NUMS = [
    ["wizard_per_day", "Wizard chats a day", false], ["grade_per_day", "Answers graded a day", false],
    ["open_roads", "Open roads at once", true], ["road_per_day", "New AI roads a day", true], ["road_per_month", "New AI roads a month", true],
    ["arena_runs_per_day", "Arena runs a day", true], ["arena_runs_per_week", "Arena runs a week", true], ["dragon_hires", "Dragon hires at a time", true],
  ];
  const AI_NUMS = [["daily_per_user", "Per student a day"], ["daily_total", "All students a day"]];

  function numRow({ label, sub, value, min = 0, max = 100000, step = 1, empty, save, decimals = 0, base }) {
    const id = "n" + Math.random().toString(36).slice(2, 8);
    const row = document.createElement("div");
    row.className = "row";
    const show = (v) => (v == null || v === "" ? "" : String(v));
    row.innerHTML = `<div class="l">${esc(label)}<small>${esc(sub || "")}${empty ? `${sub ? " · " : ""}empty = ${esc(empty)}` : ""}</small><span class="saved" id="${id}s"></span></div>
      <div class="step"><button class="m" aria-label="Less">−</button><input id="${id}" inputmode="decimal" value="${esc(show(value))}" placeholder="${empty ? "–" : ""}" aria-label="${esc(label)}"><button class="p" aria-label="More">+</button></div>`;
    const input = row.querySelector("input"), msg = row.querySelector(".saved");
    let saved = value == null ? null : Number(value), timer = null;
    const parse = () => { const t = input.value.trim(); if (t === "") return empty ? null : NaN; const n = Number(t); return Number.isFinite(n) ? n : NaN; };
    const commit = async (v, undoTo) => {
      if (v !== null && (Number.isNaN(v) || v < min || v > max)) { msg.className = "saved bad"; msg.textContent = ` Use ${min} to ${max}${empty ? ", or leave it empty" : ""}.`; return; }
      if (v === saved) { msg.textContent = ""; return; }
      msg.className = "saved"; msg.textContent = " Saving…";
      const e = await save(v);
      if (e) { msg.className = "saved bad"; msg.textContent = " Not saved: " + e; input.value = show(saved); return; }
      const before = saved; saved = v;
      msg.className = "saved";
      msg.innerHTML = undoTo === undefined ? ` Saved. <button class="link">Undo</button>` : " Put back.";
      const u = msg.querySelector("button"); if (u) u.onclick = () => { input.value = show(before); commit(before, true); };
    };
    const later = () => { clearTimeout(timer); timer = setTimeout(() => commit(parse()), 900); };
    input.oninput = later;
    input.onblur = () => { clearTimeout(timer); commit(parse()); };
    // From an empty box (the default or no limit), - and + start at a sensible number, never at 0 by surprise.
    const bump = (d) => { let v = parse(); if (v === null || Number.isNaN(v)) v = base ?? min; else v = Math.min(max, Math.max(min, +(v + d * step).toFixed(decimals))); input.value = show(v); later(); };
    row.querySelector(".m").onclick = () => bump(-1);
    row.querySelector(".p").onclick = () => bump(1);
    return row;
  }

  function textRow({ label, sub, value, placeholder, save }) {
    const row = document.createElement("div");
    row.className = "row";
    row.innerHTML = `<div class="l">${esc(label)}<small>${esc(sub || "")}</small><span class="saved"></span></div><div class="step"><input class="wide" maxlength="60" value="${esc(value || "")}" placeholder="${esc(placeholder || "")}" aria-label="${esc(label)}"></div>`;
    const input = row.querySelector("input"), msg = row.querySelector(".saved");
    let saved = value || "", timer = null;
    const commit = async () => {
      const v = input.value.trim(); if (v === saved) return;
      msg.className = "saved"; msg.textContent = " Saving…";
      const e = await save(v || null);
      if (e) { msg.className = "saved bad"; msg.textContent = " Not saved: " + e; return; }
      const before = saved; saved = v;
      msg.innerHTML = ` Saved. <button class="link">Undo</button>`;
      msg.querySelector("button").onclick = () => { input.value = before; commit(); };
    };
    input.oninput = () => { clearTimeout(timer); timer = setTimeout(commit, 1200); };
    input.onblur = () => { clearTimeout(timer); commit(); };
    return row;
  }

  function switchRow({ label, sub, value, save }) {
    const row = document.createElement("div");
    row.className = "row";
    row.innerHTML = `<div class="l">${esc(label)}<small>${esc(sub || "")}</small><span class="saved"></span></div><label class="sw" style="margin:0"><input type="checkbox" ${value ? "checked" : ""} aria-label="${esc(label)}"><i></i></label>`;
    const input = row.querySelector("input"), msg = row.querySelector(".saved");
    input.onchange = async () => {
      const v = input.checked; msg.className = "saved"; msg.textContent = " Saving…";
      const e = await save(v);
      if (e) { input.checked = !v; msg.className = "saved bad"; msg.textContent = " Not saved: " + e; return; }
      msg.innerHTML = ` ${v ? "On" : "Off"}. <button class="link">Undo</button>`;
      msg.querySelector("button").onclick = () => { input.checked = !v; input.onchange(); };
    };
    return row;
  }

  const savePlan = (plan, col) => async (v) => { const { error: e } = await sb.from("plan_limits").update({ [col]: v, updated_at: new Date().toISOString() }).eq("plan", plan); return e && e.message; };
  const saveConfig = (key) => async (v) => {
    const { error: e } = v === null || v === "" ? await sb.from("app_config").delete().eq("key", key) : await sb.from("app_config").upsert({ key, value: v, updated_at: new Date().toISOString() });
    return e && e.message;
  };
  const saveAi = (job, col) => async (v) => { const { error: e } = await sb.from("ai_settings").update({ [col]: v, updated_at: new Date().toISOString() }).eq("job", job); return e && e.message; };

  // The handful most often changed, on Home.
  async function keyNumbers(box) {
    const [{ data: pl }, { data: cfg }] = await Promise.all([sb.from("plan_limits").select("*"), sb.from("app_config").select("key,value")]);
    const P = Object.fromEntries((pl || []).map((r) => [r.plan, r])), C = Object.fromEntries((cfg || []).map((r) => [r.key, r.value]));
    box.innerHTML = `<div class="bar" style="margin:16px 0 0"><h3 style="flex:1;margin:0">Key numbers</h3><button class="link" data-t="numbers" id="allnums">All limits and prices</button></div><div class="rows"></div>`;
    box.querySelector("#allnums").onclick = () => go("numbers");
    const rows = box.querySelector(".rows");
    rows.append(
      textRow({ label: "Plus price", sub: "As students read it", value: C.plus_price, placeholder: "250 taka a month", save: saveConfig("plus_price") }),
      ...(P.free ? [numRow({ label: "Wizard chats a day, Free", value: P.free.wizard_per_day, max: 500, save: savePlan("free", "wizard_per_day") })] : []),
      ...(P.plus ? [numRow({ label: "Wizard chats a day, Plus", value: P.plus.wizard_per_day, max: 500, save: savePlan("plus", "wizard_per_day") })] : []),
      numRow({ label: "Wizard seconds a day, Free", value: C.wizard_seconds_free, min: 10, max: 86400, step: 10, empty: "60 seconds", base: 60, save: saveConfig("wizard_seconds_free") }),
    );
  }

  async function numbers() {
    body().innerHTML = "<p class='help'>Loading…</p>";
    const [{ data: pl, error }, { data: cfg }, { data: ai }] = await Promise.all([
      sb.from("plan_limits").select("*"), sb.from("app_config").select("key,value"), sb.from("ai_settings").select("job,enabled,daily_per_user,daily_total,cost_per_call_usd").order("job"),
    ]);
    if (error) { body().innerHTML = `<p class="err">Could not load: ${esc(error.message)}</p>`; return; }
    const P = Object.fromEntries((pl || []).map((r) => [r.plan, r])), C = Object.fromEntries((cfg || []).map((r) => [r.key, r.value]));
    body().innerHTML = `<h2>Limits and prices</h2>
      <p class="help">${isSuper() ? "Tap − or +, or type a number. Each one saves by itself and phones pick it up on their next open. Undo puts the old number back." : "View only. Only the super admin changes these."}</p>
      <h3>Plus</h3><div class="rows" id="g_plus"></div>
      <h3>Wizard talk time (app 1.4.0 and later)</h3><div class="rows" id="g_talk"></div>
      <h3>Free plan, per student</h3><div class="rows" id="g_free"></div>
      <h3>Plus plan, per student</h3><div class="rows" id="g_plusplan"></div>
      <h3>AI, per job</h3><div id="g_ai"></div>`;
    const $ = (q) => body().querySelector(q);
    $("#g_plus").append(
      textRow({ label: "Plus price", sub: "As students read it", value: C.plus_price, placeholder: "250 taka a month", save: saveConfig("plus_price") }),
      textRow({ label: "Plus price (Bangla)", value: C.plus_price_bn, save: saveConfig("plus_price_bn") }));
    $("#g_talk").append(
      numRow({ label: "Seconds a day, Free", value: C.wizard_seconds_free, min: 10, max: 86400, step: 10, empty: "60 seconds", base: 60, save: saveConfig("wizard_seconds_free") }),
      numRow({ label: "Seconds a day, Plus", sub: "0 = no limit", value: C.wizard_seconds_plus, min: 0, max: 86400, step: 30, empty: "no limit", save: saveConfig("wizard_seconds_plus") }));
    for (const [plan, at] of [["free", "#g_free"], ["plus", "#g_plusplan"]]) {
      if (!P[plan]) continue;
      $(at).append(...PLAN_NUMS.map(([col, label, canEmpty]) => numRow({ label, value: P[plan][col], min: col === "open_roads" ? 1 : 0, max: 1000, empty: canEmpty ? "no limit" : null, base: (P[plan === "free" ? "plus" : "free"] || {})[col] ?? 10, save: savePlan(plan, col) })));
    }
    const names = Object.fromEntries(JOBS);
    for (const r of ai || []) {
      const box = document.createElement("div"); box.className = "rows";
      box.append(
        switchRow({ label: names[r.job] || r.job, sub: "AI on for this job", value: r.enabled, save: saveAi(r.job, "enabled") }),
        ...AI_NUMS.map(([col, label]) => numRow({ label, value: r[col], min: 1, max: col === "daily_total" ? 100000 : 1000, empty: "built-in limit", base: col === "daily_total" ? 1000 : 50, save: saveAi(r.job, col) })),
        numRow({ label: "Cost per call, USD", sub: "An estimate, for Health", value: r.cost_per_call_usd, min: 0, max: 1, step: 0.0005, decimals: 4, empty: "not counted", base: 0.001, save: saveAi(r.job, "cost_per_call_usd") }));
      $("#g_ai").append(box);
    }
    lock();
  }

  // Senior roads (public.senior_roads): a senior's or a known person's real road, step by step. Saved through the
  // admin_senior_road_* functions, which check who may do what. Editors write drafts and send them for review;
  // the super admin publishes. Voice notes and photos on a step are added by the super admin.
  const TRACKS = [["competition", "Competition"], ["ambassador", "Campus ambassador"], ["job", "Job"], ["admission", "Admission"], ["life_story", "Life story"]];
  const OUTCOMES = [["", "Not set"], ["applied", "Applied"], ["shortlisted", "Shortlisted"], ["won", "Won"], ["got_role", "Got the role"], ["other", "Other"]];
  async function seniorRoads(openId) {
    mode = isSuper() ? "full" : role === "editor" ? "view+new" : "view";
    body().innerHTML = "<p>Loading…</p>";
    const { data, error } = await sb.rpc("staff_senior_roads_list");
    if (error) { body().innerHTML = `<p class="err">Could not load: ${esc(error.message)}</p>`; return; }
    if (openId) { const row = data.find((x) => x.id === openId); if (row) return seniorForm(row); }
    const st = (r) => (r.status === "draft" && r.submitted_at ? "in_review" : r.status);
    body().innerHTML = `<div class="bar"><h2 style="flex:1">Senior roads</h2>${role === "viewer" ? "" : `<button id="new">New senior road</button>`}</div>
      <p class="help">Real roads from seniors and known people, step by step. Students find them under Roads. A road goes live only with the senior's agreement to publish.</p>
      ${role === "editor" ? `<p class="note">${contributorsPublish ? "You can publish your own senior roads." : "Your senior roads go to the super admin for review and go live once published."} You can change your own roads until they go live.</p>` : role === "viewer" ? `<p class="note">View only. Only the super admin changes this.</p>` : ""}
      <div class="bar"><input id="q" placeholder="Search headlines and names" style="flex:1;min-width:180px">
        <select id="st" style="max-width:200px"><option value="">All</option><option value="draft">Drafts</option><option value="in_review">Waiting for review</option><option value="published">Published</option></select></div>
      <div class="card" id="tbl"></div>`;
    const drawRows = () => {
      const q = body().querySelector("#q").value.trim().toLowerCase(), f = body().querySelector("#st").value;
      const rows = data.filter((r) => (!f || st(r) === f) && (!q || `${r.headline} ${r.full_name} ${(r.tags || []).join(" ")}`.toLowerCase().includes(q)));
      body().querySelector("#tbl").innerHTML = rows.length ? `<table><tr><th>Road</th><th>Track</th><th>Steps</th><th>Status</th><th></th></tr>${rows.map((r) => `<tr><td><b>${esc(r.headline)}</b>${r.mine && !isSuper() ? ` <span class="pill">yours</span>` : ""}<div class="help">${esc(r.full_name)}${r.institution ? " · " + esc(r.institution) : ""}</div></td>
        <td>${esc((Object.fromEntries(TRACKS))[r.track] || r.track)}</td><td>${(r.steps || []).length}</td><td><span class="pill ${esc(st(r))}">${esc(statusName(st(r)))}</span></td>
        <td><button class="ghost" data-sr="${esc(r.id)}">Open</button></td></tr>`).join("")}</table>` : `<p class="help">${data.length ? "Nothing matches." : "No senior roads yet."}</p>`;
      body().querySelectorAll("[data-sr]").forEach((b) => (b.onclick = () => seniorForm(data.find((x) => x.id === b.dataset.sr))));
    };
    body().querySelector("#q").oninput = drawRows;
    body().querySelector("#st").onchange = drawRows;
    const nb = body().querySelector("#new"); if (nb) nb.onclick = () => seniorForm(null);
    drawRows();
  }

  function seniorForm(row) {
    const r = row || { name_display: "first", track: "competition", lang: "en", steps: [], tags: [], status: "draft" };
    const live = r.status === "published";
    const editable = isSuper() || (role === "editor" && (!row || (r.mine && (!live || contributorsPublish))));
    const goLive = isSuper() || (role === "editor" && contributorsPublish);
    mode = editable ? "full" : "view";
    const opt = (list, v) => list.map(([k, l]) => `<option value="${k}" ${String(v || "") === k ? "selected" : ""}>${esc(l)}</option>`).join("");
    const stepLines = (r.steps || []).map((x) => [x.title || "", x.note || ""].join(" | ").replace(/ \| $/, "")).join("\n");
    body().innerHTML = `<div class="bar"><button class="ghost" id="back">Back</button><h2 style="flex:1">${row ? (editable ? "Edit senior road" : "Senior road") : "New senior road"}</h2>${row ? `<span class="pill ${esc(r.submitted_at && !live ? "in_review" : r.status)}">${esc(statusName(r.submitted_at && !live ? "in_review" : r.status))}</span>` : ""}</div>
      ${!editable ? `<p class="note">View only. ${role === "editor" ? "You can change only your own roads, before they go live." : "Only the super admin changes this."}</p>` : ""}
      <div class="card"><div class="grid">
        <div><label for="s_name">Senior's full name *</label><input id="s_name" maxlength="120" value="${esc(r.full_name)}"></div>
        <div><label for="s_disp">Name shown to students</label><select id="s_disp">${opt([["first", "First name only"], ["full", "Full name"], ["anonymous", "No name"]], r.name_display)}</select></div>
        <div><label for="s_head">Headline * (what they did, in a line)</label><input id="s_head" maxlength="140" value="${esc(r.headline)}"></div>
        <div><label for="s_inst">University or workplace</label><input id="s_inst" maxlength="120" value="${esc(r.institution)}"></div>
        <div><label for="s_year">Year</label><input id="s_year" maxlength="40" value="${esc(r.year_label)}"></div>
        <div><label for="s_track">Track</label><select id="s_track">${opt(TRACKS, r.track)}</select></div>
        <div><label for="s_out">How it ended</label><select id="s_out">${opt(OUTCOMES, r.outcome)}</select></div>
        <div><label for="s_lang">Written in</label><select id="s_lang">${opt([["en", "English"], ["bn", "Bangla"]], r.lang)}</select></div>
      </div>
      <label for="s_start">Where they started (optional)</label><input id="s_start" maxlength="300" value="${esc(r.starting_point)}">
      <label for="s_story">Their story, in their words (optional)</label><textarea id="s_story" maxlength="4000">${esc(r.story)}</textarea>
      <label for="s_steps">Steps: one per line, as  title | what they did and what helped *</label>
      <p class="help">Up to 20 steps. No emails, phone numbers, handles or profile links anywhere: the database refuses them.</p>
      <textarea id="s_steps" style="min-height:160px">${esc(stepLines)}</textarea>
      <div class="grid"><div><label for="s_tags">Tags (comma separated)</label><input id="s_tags" value="${esc((r.tags || []).join(", "))}"></div>
        <div><label for="s_dur">How long it took (optional)</label><input id="s_dur" maxlength="40" value="${esc(r.duration)}"></div></div>
      <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="s_consent" style="width:auto" ${r.consent ? "checked" : ""}> The senior agreed to publish this road</label>
      </div>
      <p class="err" id="err"></p>
      <div class="bar"><button class="ghost" id="save">Save as draft</button>
        ${goLive ? `<button id="pub">${live ? "Save and keep published" : "Publish"}</button>` : `<button id="review">${r.submitted_at ? "Save, still waiting for review" : "Send for review"}</button>`}
        ${row && live && isSuper() ? `<button class="ghost" id="unpub">Unpublish</button>` : ""}
        ${row && isSuper() ? `<button class="warn" id="del">Delete</button>` : ""}</div>`;
    const $ = (q) => body().querySelector(q);
    $("#back").onclick = () => seniorRoads();
    const read = () => {
      const old = r.steps || [];
      const steps = $("#s_steps").value.split("\n").map((l) => l.trim()).filter(Boolean).map((l, i) => {
        const [title, ...rest] = l.split("|").map((x) => x.trim());
        return { ...(old[i] || {}), title, note: rest.join(" | ") };
      });
      return {
        ...(row ? { id: row.id } : {}), full_name: $("#s_name").value.trim(), name_display: $("#s_disp").value, headline: $("#s_head").value.trim(),
        institution: $("#s_inst").value.trim(), year_label: $("#s_year").value.trim(), track: $("#s_track").value, outcome: $("#s_out").value,
        lang: $("#s_lang").value, starting_point: $("#s_start").value.trim(), story: $("#s_story").value.trim(), steps,
        tags: $("#s_tags").value.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 12), duration: $("#s_dur").value.trim(),
        consent: $("#s_consent").checked,
        // Kept as they are: fields this form does not show.
        program_id: r.program_id || "", match_key: r.match_key || null, badge_checked: r.badge_checked || "", social_consent: !!r.social_consent,
      };
    };
    const check = (v) => !v.full_name ? "Add the senior's full name." : !v.headline ? "Add a headline." : !v.steps.length ? "Add at least one step." : v.steps.length > 20 ? "At most 20 steps." : v.steps.some((x) => !x.title) ? "Every step needs a title." : "";
    const go = async (extra, then) => {
      const v = read(), e = check(v); $("#err").textContent = e; if (e) return null;
      const { data: id, error } = await sb.rpc("admin_senior_road_save", { p: { ...v, ...extra } });
      if (error) { $("#err").textContent = "Could not save: " + error.message; return null; }
      if (then) { const { error: e2 } = await sb.rpc("admin_senior_road_publish", { p_id: id, p_publish: then === "publish" }); if (e2) { $("#err").textContent = "Saved, but could not " + then + ": " + e2.message; return id; } }
      return id;
    };
    const reopen = async (id, msg) => { await seniorRoads(id); const er = body().querySelector("#err"); if (er) er.textContent = msg; };
    $("#save").onclick = async () => { const id = await go({}); if (id) reopen(id, live ? "Saved." : "Saved as draft. Students don't see drafts."); };
    if ($("#review")) $("#review").onclick = async () => { const id = await go({ submit: true }); if (id) reopen(id, "Sent for review. Students see it once the super admin publishes it."); };
    if ($("#pub")) $("#pub").onclick = async () => {
      if (!$("#s_consent").checked && r.subject_type !== "public_figure") { $("#err").textContent = "Tick \"The senior agreed to publish\" first."; return; }
      if (!live && !confirm("Publish this road? Students see it on their next open.")) return;
      const id = await go({}, live ? null : "publish"); if (id) reopen(id, "Published. Phones get it on their next open.");
    };
    if ($("#unpub")) $("#unpub").onclick = async () => { const { error } = await sb.rpc("admin_senior_road_publish", { p_id: row.id, p_publish: false }); if (error) $("#err").textContent = error.message; else reopen(row.id, "Unpublished."); };
    if ($("#del")) $("#del").onclick = async () => {
      if (!confirm("Delete this senior road for good? This cannot be undone.")) return;
      const { error } = await sb.rpc("admin_senior_road_delete", { p_id: row.id });
      if (error) $("#err").textContent = error.message; else seniorRoads();
    };
  }

  // Team (super admin only): who is on the list and what each can do. A person signs in once with Google, then
  // you add their email here. Nobody else can change this list.
  async function team() {
    body().innerHTML = "<p class='help'>Loading…</p>";
    const [{ data, error }, { data: cfg }] = await Promise.all([sb.rpc("staff_list"), sb.from("app_config").select("value").eq("key", "contributors_publish").maybeSingle()]);
    if (error) { body().innerHTML = `<p class="err">Could not load: ${esc(error.message)}</p>`; return; }
    const on = !!(cfg && cfg.value === true);
    const seen = (t) => (t ? "Last in " + new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "Never signed in");
    body().innerHTML = `<h2>Team</h2><p class="help">Everyone here sees every page. People who add roads also write senior, partner and ready roads. Only super admins change anything else, and only they change this list.</p>
      <div class="rows">${data.map((m) => `<div class="row" style="flex-wrap:wrap"><div class="l"><b style="word-break:break-all">${esc(m.email)}</b><small>${esc(seen(m.last_sign_in_at))}</small></div>
        ${m.role === "super_admin" ? `<span class="pill">Super admin</span>` : `<div class="seg" data-email="${esc(m.email)}"><button data-r="viewer" class="${m.role === "viewer" ? "on" : ""}">View only</button><button data-r="editor" class="${m.role === "editor" ? "on" : ""}">Adds roads</button><button data-r="none">Remove</button></div>`}</div>`).join("")}</div>
      <p class="err" id="t_err"></p>
      <h3>Add someone</h3><div class="card"><p class="help" style="margin-top:0">They sign in here once with Google first (they'll see "not on the team list yet"), then you add that email.</p>
        <input id="t_email" type="email" placeholder="Their Google email" autocomplete="off">
        <div class="bar" style="margin:10px 0 0"><div class="seg" id="t_role"><button data-r="viewer" class="on">View only</button><button data-r="editor">Adds roads</button></div><button id="t_add" style="margin-left:auto">Add</button></div></div>
      <h3>Roads from the team</h3><div class="rows" id="t_pubrow"></div>`;
    const B = body(), err = B.querySelector("#t_err");
    const setRole = async (email, r) => {
      err.textContent = "";
      const { error: e } = await sb.rpc("set_staff_role", { p_email: email, p_role: r });
      if (e) { err.textContent = e.message === "no_such_user" ? "No account with that email yet. Ask them to sign in here once with Google first." : "Could not save: " + e.message; return false; }
      return true;
    };
    B.querySelectorAll(".seg[data-email] button").forEach((b) => (b.onclick = async () => {
      const email = b.closest(".seg").dataset.email, r = b.dataset.r;
      if (r === "none" && !confirm(`Take ${email} off the team list? They will no longer see the control room.`)) return;
      if (await setRole(email, r)) team();
    }));
    let addRole = "viewer";
    B.querySelectorAll("#t_role button").forEach((b) => (b.onclick = () => { addRole = b.dataset.r; B.querySelectorAll("#t_role button").forEach((x) => x.classList.toggle("on", x === b)); }));
    B.querySelector("#t_add").onclick = async () => {
      const email = B.querySelector("#t_email").value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { err.textContent = "Write their email."; return; }
      if (await setRole(email, addRole)) team();
    };
    B.querySelector("#t_pubrow").append(switchRow({ label: "Their roads go live at once", sub: "Off: they wait for your review on Home", value: on,
      save: async (v) => { const { error: e } = v ? await sb.from("app_config").upsert({ key: "contributors_publish", value: true, updated_at: new Date().toISOString() }) : await sb.from("app_config").delete().eq("key", "contributors_publish"); return e && e.message; } }));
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
      <div class="bar"><button class="${show === "waiting" ? "" : "ghost"}" data-show="waiting">Waiting</button><button class="${show === "done" ? "" : "ghost"}" data-show="done">Checked</button>${isSuper() ? `<span style="flex:1"></span><button class="ghost" id="pf_people">Checkers</button>` : ""}</div>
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
  async function appSettings(questionsOnly = false) {
    const box = document.createElement("div");
    box.className = "card";
    body().appendChild(box);
    const { data, error } = await sb.from("app_config").select("key,value");
    if (error) { box.innerHTML = `<p class="err">Could not load the app settings: ${esc(error.message)}</p>`; return; }
    const cur = Object.fromEntries((data || []).map((r) => [r.key, r.value]));
    const str = (k) => (cur[k] == null ? "" : String(cur[k]));
    const prompts = (Array.isArray(cur.wizard_prompts) ? cur.wizard_prompts : []).flatMap((c) => (c.prompts || []).map((q) => [c.en, c.bn || "", q.en, q.bn || ""].join(" | ").replace(/( \| )+$/, ""))).join("\n");
    box.innerHTML = `${questionsOnly ? `<p class="help" style="margin-top:0">The ready questions the Wizard offers, in app 1.4.0 and later. Prices and talk time are in Numbers.</p>` : `<h3>App settings</h3><p class="help">For app 1.4.0 and later. Leave a box empty to keep the app's own default: no price shown, 60 seconds of Wizard time a day on Free, no limit on Plus, the built-in questions.</p>`}
      <div class="grid" ${questionsOnly ? "hidden" : ""}>
        <div><label for="as_price">Plus price, as students read it</label><input id="as_price" maxlength="60" placeholder="250 taka a month" value="${esc(str("plus_price"))}"></div>
        <div><label for="as_price_bn">Plus price (Bangla)</label><input id="as_price_bn" maxlength="60" value="${esc(str("plus_price_bn"))}"></div>
        <div><label for="as_free">Wizard seconds a day, Free</label><input id="as_free" type="number" min="10" max="86400" placeholder="60" value="${esc(str("wizard_seconds_free"))}"></div>
        <div><label for="as_plus">Wizard seconds a day, Plus (0 = no limit)</label><input id="as_plus" type="number" min="0" max="86400" value="${esc(str("wizard_seconds_plus"))}"></div>
        <div><label for="as_gid">Google sign-in client ID (in-app sign-in)</label><input id="as_gid" maxlength="120" placeholder="….apps.googleusercontent.com" value="${esc(str("google_web_client_id"))}"></div>
      </div>
      <p class="help">The client ID is the one in Supabase under Authentication, Sign In / Providers, Google. Set it only after the Android sign-in client exists in Google Cloud. Empty keeps sign-in in the browser.</p>
      <label for="as_prompts">The Wizard's ready questions: one per line, as  category | category (Bangla) | question | question (Bangla)</label>
      <p class="help">Lines with the same category go together, in this order. Empty keeps the built-in questions. Example:  Exams | পরীক্ষা | Quiz me on chapter 1 | প্রথম অধ্যায় থেকে প্রশ্ন করো</p>
      <textarea id="as_prompts" style="min-height:160px">${esc(prompts)}</textarea>
      <div ${questionsOnly ? "hidden" : ""}>
      <label for="as_ask">The Wizard's start questions for every road that has none of its own: one per line, as  id | question | answers | his replies | faces | days and minutes</label>
      <p class="help">Same lines as in a road template. Empty keeps the app's own four (why, where you are, when, time a day). Example:  when | When do you want to finish it? | week = This week; month = This month | week = Then we move fast. | week = impressed | week = 7 days; month = 30 days</p>
      <textarea id="as_ask" style="min-height:120px">${esc(askToLines(cur.road_start_questions))}</textarea>
      <label for="as_ask_bn">The same in Bangla (optional):  id | question | answers | his replies</label>
      <textarea id="as_ask_bn" style="min-height:80px">${esc(askToLinesBn(cur.road_start_questions))}</textarea>
      <label class="chips"><input type="checkbox" id="as_ask_off" ${cur.road_start_off === true ? "checked" : ""}> Turn off the Wizard's start questions on every road</label>
      </div>
      <p class="err"></p><button id="as_save">${questionsOnly ? "Save the questions" : "Save app settings"}</button>`;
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
      const sq = compileAsk(linesToItems(g("#as_ask"), ASK_PARTS), linesToItems(g("#as_ask_bn"), ASK_PARTS_BN), "", "");
      if (sq.error) { err.textContent = sq.error; return; }
      const free = g("#as_free"), plus = g("#as_plus");
      const gid = g("#as_gid");
      if (gid && !/^[A-Za-z0-9-]+\.apps\.googleusercontent\.com$/.test(gid)) { err.textContent = "The Google client ID ends in .apps.googleusercontent.com, with no spaces."; return; }
      if (free && !(parseInt(free, 10) >= 10)) { err.textContent = "Free Wizard seconds must be 10 or more."; return; }
      if (plus && !(parseInt(plus, 10) >= 0)) { err.textContent = "Plus Wizard seconds must be 0 or more."; return; }
      const want = {
        plus_price: g("#as_price") || null, plus_price_bn: g("#as_price_bn") || null,
        wizard_seconds_free: free ? parseInt(free, 10) : null, wizard_seconds_plus: plus ? parseInt(plus, 10) : null,
        wizard_prompts: cats.length ? cats : null,
        google_web_client_id: gid || null,
        road_start_questions: questionsOnly ? cur.road_start_questions || null : sq.ask,
        road_start_off: questionsOnly ? cur.road_start_off || null : box.querySelector("#as_ask_off").checked ? true : null,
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
