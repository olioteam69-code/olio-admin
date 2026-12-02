/* Olio control room (Phase 1 of the 2 Dec build plan).
   One page to push content into the app without an update: Home cards, Deadline Radar, flashcard decks,
   Wizard notes, and the AI settings per job. Everything is a row in public.catalog_items (or public.ai_settings);
   each kind's fields are described once in KINDS below, and the forms are drawn from that, so a new kind of content
   is a new entry here, not a new page.
   Security: every write is checked by Row Level Security with public.is_admin(). Every change is kept in
   catalog_item_versions (who, when, the whole row).
   Usage: mount(element, supabaseClient). Works alone (index.html) or as a tab inside the console. */

const STAGES = [["university", "In university"], ["final_year", "Final year"], ["graduated", "Just graduated"], ["working", "Working, want a change"]];
const FIELDS = [["business", "Business"], ["engineering", "Engineering"], ["science", "Science"], ["medicine", "Medicine"], ["arts", "Arts and humanities"], ["other", "Other"]];
const GOALS = [["first_job", "First job"], ["internship", "Internship"], ["study_abroad", "Study abroad"], ["govt_job", "Government job (BCS)"], ["start_something", "Start something"], ["better_grades", "Better grades"], ["not_sure", "Not sure yet"]];

// Each kind: its label, a one-line help, and its own payload fields (common fields are added to every form).
// Field types: text, textarea, url, select, lines (one item per line, parts split by " | ").
const KINDS = {
  home_card: {
    label: "Home cards", one: "Home card",
    help: "Shown in \"For you\" on Home, up to 3 a day, highest priority first.",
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
  wizard_note: {
    label: "Wizard notes", one: "Wizard note",
    help: "Background the Wizard knows when it talks to matching students. Keep it to facts. It stops on its end date.",
    needsEnd: true,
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
    if (!ok) {
      el.innerHTML = `<h1>Olio control room</h1><p>This account (${esc(session.user.email)}) is not an Olio admin.</p><button class="ghost" id="out">Sign out</button>`;
      el.querySelector("#out").onclick = async () => { await sb.auth.signOut(); start(); };
      return;
    }
    shell(session.user.email);
  }

  function shell(email) {
    el.innerHTML = `<div class="bar"><h1 style="flex:1">Olio control room</h1><span class="help">${esc(email)}</span><button class="ghost" id="out">Sign out</button></div>
      <div class="tabs">${Object.entries(KINDS).map(([k, v]) => `<button data-t="${k}">${esc(v.label)}</button>`).join("")}<button data-t="ai">AI settings</button></div><div id="body"></div>`;
    el.querySelector("#out").onclick = async () => { await sb.auth.signOut(); start(); };
    el.querySelectorAll(".tabs button").forEach((b) => (b.onclick = () => { tab = b.dataset.t; draw(); }));
    draw();
  }

  function draw() {
    el.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.t === tab));
    if (tab === "ai") return aiSettings();
    list(tab);
  }

  const body = () => el.querySelector("#body");

  async function list(kind) {
    const K = KINDS[kind];
    body().innerHTML = "<p>Loading…</p>";
    const { data, error } = await sb.from("catalog_items").select("id,title,status,starts_on,ends_on,deadline_at,priority,version,updated_at,audience,tags")
      .eq("kind", kind).neq("status", "archived").order("updated_at", { ascending: false }).limit(200);
    if (error) { body().innerHTML = `<p class="err">Could not load: ${esc(error.message)}</p>`; return; }
    const rows = data.map((r) => `<tr><td><b>${esc(r.title)}</b><div class="help">${esc((r.tags || []).join(", "))}</div></td>
      <td><span class="pill ${esc(r.status)}">${esc(r.status)}</span></td>
      <td>${esc(r.starts_on)}${r.ends_on ? " to " + esc(r.ends_on) : ""}${r.deadline_at ? "<div class='help'>deadline " + esc(r.deadline_at.slice(0, 10)) + "</div>" : ""}</td>
      <td>${esc(who(r.audience))}</td><td>v${r.version}</td><td><button class="ghost" data-id="${esc(r.id)}">Open</button></td></tr>`).join("");
    body().innerHTML = `<div class="bar"><h2 style="flex:1">${esc(K.label)}</h2><button id="new">New ${esc(K.one.toLowerCase())}</button></div>
      <p class="help">${esc(K.help)}</p>
      <div class="card">${data.length ? `<table><tr><th>Title</th><th>Status</th><th>Dates</th><th>Who sees it</th><th>Version</th><th></th></tr>${rows}</table>` : "<p class='help'>Nothing here yet.</p>"}</div>`;
    body().querySelector("#new").onclick = () => form(kind, null);
    body().querySelectorAll("button[data-id]").forEach((b) => (b.onclick = async () => {
      const { data: row, error: e } = await sb.from("catalog_items").select("*").eq("id", b.dataset.id).single();
      if (e) return alert("Could not open: " + e.message);
      form(kind, row);
    }));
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
    if (f.type === "textarea") return `<label for="${id}">${esc(f.label)}${req}</label><textarea id="${id}" maxlength="${f.max || 2000}">${esc(val)}</textarea>`;
    if (f.type === "lines") return `<label for="${id}">${esc(f.label)}${req}</label><textarea id="${id}" style="min-height:160px">${esc(itemsToLines(val, f.parts))}</textarea>`;
    if (f.type === "select") return `<label for="${id}">${esc(f.label)}${req}</label><select id="${id}"><option value="">Choose…</option>${f.options.map(([v, l]) => `<option value="${v}" ${val === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
    return `<label for="${id}">${esc(f.label)}${req}</label><input id="${id}" type="${f.type === "url" ? "url" : "text"}" maxlength="${f.max || 500}" value="${esc(val)}">`;
  }

  function form(kind, row) {
    const K = KINDS[kind], r = row || { status: "draft", starts_on: today(), payload: {}, audience: {}, tags: [], priority: 0, source: "olio" };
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
        ${row ? `<button class="warn" id="archive">Archive</button><button class="ghost" id="history">History</button>` : ""}
      </div><div id="hist"></div>`;
    const $ = (s) => body().querySelector(s);
    $("#back").onclick = () => list(kind);
    const read = () => {
      const payload = {};
      for (const f of K.fields) {
        const v = $("#f_" + f.key).value;
        payload[f.key] = f.type === "lines" ? linesToItems(v, f.parts) : v.trim();
      }
      const ticked = (n) => [...body().querySelectorAll(`input[name="${n}"]:checked`)].map((i) => i.value);
      const audience = {}; for (const n of ["stages", "fields", "goals"]) { const t = ticked(n); if (t.length) audience[n] = t; }
      const dl = K.needsDeadline ? $("#c_deadline").value : "";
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
        if (f.type === "url" && x && !/^https:\/\//.test(x)) return `"${f.label}" must start with https://`;
        if (f.type === "lines" && Array.isArray(x)) {
          if (x.some((c) => !c.front || !c.back)) return "Every card needs a front and a back.";
          if (f.minItems && x.length && x.length < f.minItems) return `A deck needs at least ${f.minItems} cards.`;
          if (f.maxItems && x.length > f.maxItems) return `Keep a deck to ${f.maxItems} cards; split it into two.`;
        }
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

  async function aiSettings() {
    body().innerHTML = "<p>Loading…</p>";
    const { data, error } = await sb.from("ai_settings").select("*").order("job");
    if (error) { body().innerHTML = `<p class="err">Could not load: ${esc(error.message)}</p>`; return; }
    const label = Object.fromEntries(JOBS);
    body().innerHTML = `<h2>AI settings</h2><p class="help">Each AI job reads its row on every call. Change one thing at a time and test it on your phone. These start as exactly what the app uses today.</p>
      ${data.map((r) => `<div class="card" data-job="${esc(r.job)}"><h3>${esc(label[r.job] || r.job)}</h3><div class="grid">
        <div><label>Model</label><input data-k="model" value="${esc(r.model)}"></div>
        <div><label>Fallback model</label><input data-k="fallback_model" value="${esc(r.fallback_model || "")}"></div>
        <div><label>Temperature (0 to 2)</label><input data-k="temperature" type="number" step="0.1" min="0" max="2" value="${esc(r.temperature)}"></div>
        <div><label>Max answer length (tokens)</label><input data-k="max_output_tokens" type="number" value="${esc(r.max_output_tokens ?? "")}"></div>
        <div><label>On</label><select data-k="enabled"><option value="true" ${r.enabled ? "selected" : ""}>On</option><option value="false" ${r.enabled ? "" : "selected"}>Off</option></select></div>
      </div>
      <label>Extra instructions (added to the prompt)</label><textarea data-k="extra_instructions" maxlength="1500">${esc(r.extra_instructions || "")}</textarea>
      <label>Blocked topics (comma separated)</label><input data-k="blocked_topics" value="${esc((r.blocked_topics || []).join(", "))}">
      <p class="err"></p><button>Save ${esc(label[r.job] || r.job)}</button><span class="help"> Last changed ${esc(new Date(r.updated_at).toLocaleString())}</span></div>`).join("")}`;
    body().querySelectorAll("[data-job]").forEach((card) => (card.querySelector("button").onclick = async () => {
      const g = (k) => card.querySelector(`[data-k="${k}"]`).value.trim();
      const t = parseFloat(g("temperature"));
      const err = card.querySelector(".err");
      if (!g("model")) { err.textContent = "A model is needed."; return; }
      if (!(t >= 0 && t <= 2)) { err.textContent = "Temperature is between 0 and 2."; return; }
      if (!confirm("Every student's next AI call uses this. Save?")) return;
      const upd = {
        model: g("model"), fallback_model: g("fallback_model") || null, temperature: t,
        max_output_tokens: g("max_output_tokens") ? parseInt(g("max_output_tokens"), 10) : null,
        enabled: g("enabled") === "true", extra_instructions: g("extra_instructions") || null,
        blocked_topics: g("blocked_topics").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean),
        updated_at: new Date().toISOString(),
      };
      const { error: e } = await sb.from("ai_settings").update(upd).eq("job", card.dataset.job);
      err.textContent = e ? "Could not save: " + e.message : "Saved.";
    }));
  }
}

if (typeof window !== "undefined") window.OlioControlRoom = { mount };
