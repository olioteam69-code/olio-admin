// Arena v2 script (9 Dec 2026): the team writes a role-play week as plain lines; this turns it into the scenario the
// app reads (catalog_items.payload with format "scenes"). Nothing here calls an AI. Each line starts with a word in
// capitals; parts are split by " | " and the Bangla part is always optional.
//
//   ROLE      You're the PM today. | আজ তুমি ...                      the Wizard's first line
//   SKILL     Finding the real need | ...                              shown on the discovery screen
//   WEEK      PM week | ...                                            the week's name on the map
//   DAY       Make the calls | ...                                     starts a day (2 to 5 days)
//   INTRO     Day 1. Three calls are waiting. | ...
//   CALL      Sales lead | সেলস লিড | gold                             starts a call (tone: gold, green, violet, blue, clay)
//   TWIST     Support lead | ... | violet                              a twist call: wrong cards say "Look again?"
//   SAY       Hi. Sales lead here. | ...                               what the caller says (one or more)
//   CARD      20 | card text | card (bn) | reply | reply (bn) | debrief | debrief (bn)
//   CARD      wrong | card text | card (bn)                            on a twist: a wrong card
//   DISCOVERY You spotted the real problem | ... | The export was a fix for lost drafts. | ...
//   MISSION   2 | Write a one-page PRD | ... | hint | hint (bn)        the number is the day it belongs to
//   CLOSE     Good first day. | ...                                    the Wizard's line on the debrief
//
// Lines starting with # are notes and are skipped.

const TONES = ["gold", "green", "violet", "blue", "clay"];

export function compileArenaScript(text) {
  const out = { format: "scenes", version: 1, days: [] };
  let day = null, call = null;
  const lines = String(text || "").split("\n");
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim();
    if (!raw || raw.startsWith("#")) continue;
    const m = /^([A-Z]+)\s+(.*)$/.exec(raw);
    if (!m) return { error: `Line ${i + 1}: start with a word like DAY, CALL, SAY or CARD.` };
    const [, word, rest] = m;
    const p = rest.split("|").map((x) => x.trim());
    const at = `Line ${i + 1} (${word})`;
    const needDay = () => (day ? "" : `${at}: put a DAY line first.`);
    const needCall = () => (call ? "" : `${at}: put a CALL or TWIST line first.`);
    let e = "";
    switch (word) {
      case "ROLE": out.role_line = p[0]; out.role_line_bn = p[1] || ""; break;
      case "SKILL": out.skill = p[0]; out.skill_bn = p[1] || ""; break;
      case "WEEK": out.week_name = p[0]; out.week_name_bn = p[1] || ""; break;
      case "DAY":
        if (!p[0]) { e = `${at}: give the day a title.`; break; }
        day = { title: p[0], title_bn: p[1] || "", calls: [], missions: [] }; call = null; out.days.push(day); break;
      case "INTRO": if ((e = needDay())) break; day.intro = p[0]; day.intro_bn = p[1] || ""; break;
      case "CLOSE": if ((e = needDay())) break; day.close = p[0]; day.close_bn = p[1] || ""; break;
      case "DISCOVERY":
        if ((e = needDay())) break;
        if (!p[0] || !p[2]) { e = `${at}: write  title | title (bn) | line | line (bn).`; break; }
        Object.assign(day, { discovery_title: p[0], discovery_title_bn: p[1] || "", discovery_line: p[2], discovery_line_bn: p[3] || "" }); break;
      case "CALL": case "TWIST": {
        if ((e = needDay())) break;
        if (!p[0]) { e = `${at}: say who is calling.`; break; }
        const tone = (p[2] || "gold").toLowerCase();
        if (!TONES.includes(tone)) { e = `${at}: the colour must be one of ${TONES.join(", ")}.`; break; }
        call = { who: p[0], who_bn: p[1] || "", tone, twist: word === "TWIST", lines: [], lines_bn: [], choices: [] };
        day.calls.push(call); break;
      }
      case "SAY": if ((e = needCall())) break; call.lines.push(p[0]); call.lines_bn.push(p[1] || p[0]); break;
      case "CARD": {
        if ((e = needCall())) break;
        const wrong = /^wrong$/i.test(p[0]);
        const energy = wrong ? 0 : Number(p[0]);
        if (!wrong && !(Number.isInteger(energy) && energy >= 0 && energy <= 50)) { e = `${at}: start with the dragon energy (0 to 50) or the word wrong.`; break; }
        if (!p[1]) { e = `${at}: write the card's text.`; break; }
        if (wrong && !call.twist) { e = `${at}: only a TWIST call can have a wrong card.`; break; }
        const c = { text: p[1], text_bn: p[2] || "", energy, reply: p[3] || "", reply_bn: p[4] || "", debrief: p[5] || "", debrief_bn: p[6] || "" };
        if (wrong) c.right = false;
        call.choices.push(c); break;
      }
      case "MISSION": {
        if ((e = needDay())) break;
        const d = Number(p[0]);
        if (!Number.isInteger(d) || d < 1 || d > 5 || !p[1]) { e = `${at}: write  day number | title | title (bn) | hint | hint (bn).`; break; }
        day.missions.push({ day: d, title: p[1], title_bn: p[2] || "", hint: p[3] || "", hint_bn: p[4] || "" }); break;
      }
      default: e = `${at}: unknown word. Use ROLE, SKILL, WEEK, DAY, INTRO, CALL, TWIST, SAY, CARD, DISCOVERY, MISSION or CLOSE.`;
    }
    if (e) return { error: e };
  }
  if (out.days.length < 1 || out.days.length > 5) return { error: "Write 1 to 5 days." };
  for (const [di, d] of out.days.entries()) {
    if (d.calls.length < 1 || d.calls.length > 5) return { error: `Day ${di + 1}: write 1 to 5 calls.` };
    for (const [ci, c] of d.calls.entries()) {
      const where = `Day ${di + 1}, call ${ci + 1} (${c.who})`;
      if (!c.lines.length) return { error: `${where}: add at least one SAY line.` };
      if (c.choices.length < 2 || c.choices.length > 4) return { error: `${where}: write 2 to 4 cards.` };
      if (c.twist && !c.choices.some((x) => x.right !== false)) return { error: `${where}: a twist needs at least one right card.` };
      if (c.twist && !c.choices.some((x) => x.right === false)) return { error: `${where}: a twist needs at least one wrong card.` };
    }
    for (const m of d.missions) if (m.day > out.days.length) return { error: `Day ${di + 1}: a mission is for day ${m.day}, but there are ${out.days.length} days.` };
  }
  return { payload: out };
}
