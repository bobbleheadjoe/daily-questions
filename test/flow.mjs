// node test/flow.mjs <port> : answers the questions with the keyboard in the open test vault and checks what lands in the notes.
// Run in a vault whose daily notes for today and yesterday this script may create (the Empty test vault).
import assert from "node:assert/strict";
import { connect, press, sleep } from "./lib.mjs";
const c = await connect(process.argv[2]);
await c.run("guard.js");
await c.call("Emulation.setFocusEmulationEnabled", { enabled: true });
const log = (...a) => console.log("ok ", ...a);
const state = () => c.ev(`
  const m = [...document.querySelectorAll('.dq-modal')].pop();
  if (!m || !m.isConnected) return null;
  return {
    sentence: m.querySelector('.dq-sentence')?.textContent ?? null,
    count: m.querySelector('.dq-count')?.textContent,
    day: m.querySelector('.dq-day-main')?.textContent,
    selected: m.querySelector('.dq-num.is-selected')?.textContent ?? null,
    answeredDots: m.querySelectorAll('.dq-dot.is-answered').length,
    skip: m.querySelector('.dq-skip')?.textContent,
    done: m.querySelector('.dq-done-title')?.textContent ?? null,
    where: m.querySelector('.dq-done-where')?.textContent ?? null,
    summary: [...m.querySelectorAll('.dq-sum-row')].map((r) => r.textContent),
  };`);
const fm = (path) => c.ev(`const f = app.vault.getAbstractFileByPath(${JSON.stringify(path)}); if (!f) return null; await new Promise((r) => setTimeout(r, 300)); return app.metadataCache.getFileCache(f)?.frontmatter ?? {};`);
const text = (path) => c.ev(`const f = app.vault.getAbstractFileByPath(${JSON.stringify(path)}); return f ? await app.vault.read(f) : null;`);

const days = JSON.parse(await c.ev(`const p = app.plugins.plugins['daily-questions']; const t = window.moment(); return JSON.stringify({ today: p.store.pathFor(t.format('YYYY-MM-DD')), yesterday: p.store.pathFor(t.clone().subtract(1,'day').format('YYYY-MM-DD')), qs: p.questions().map((q) => q.key) });`));
console.log(days);
// Start clean: remove only the two notes this script makes.
await c.ev(`for (const p of [${JSON.stringify(days.today)}, ${JSON.stringify(days.yesterday)}]) { const f = app.vault.getAbstractFileByPath(p); if (f) await app.vault.delete(f); } for (const b of document.querySelectorAll('.dq-modal .modal-header-button')) b.click(); document.querySelectorAll('.dq-test-settings').forEach((m) => m.remove()); await new Promise((r) => setTimeout(r, 250)); return 1;`);
await c.ev(`app.workspace.getLeavesOfType('daily-questions-review').forEach((l) => l.detach()); return 1;`);

await c.ev(`app.commands.executeCommandById('daily-questions:answer-today'); await new Promise((r) => setTimeout(r, 400)); return 1;`);
let s = await state();
assert.equal(s.sentence, "Did I do my best to set clear goals today?");
assert.equal(s.day, "Today");
assert.equal(s.count, "1 of 6");
assert.equal(s.skip, "Skip");
log("opens on question 1 for today", s.sentence);

await press(c, "8");
await sleep(450);
s = await state();
assert.equal(s.count, "2 of 6");
assert.equal(s.answeredDots, 1);
let f = await fm(days.today);
assert.deepEqual(f, { goals: 8 });
log("8 saved as a number and moved on:", JSON.stringify(f));

await press(c, "0");
await sleep(450);
await press(c, "ArrowRight"); // skip "find meaning"
await sleep(300);
s = await state();
assert.equal(s.count, "4 of 6");
await press(c, "ArrowLeft");
await sleep(300);
s = await state();
assert.equal(s.sentence, "Did I do my best to find meaning today?");
assert.equal(s.selected, null);
log("0 = 10, → skips, ← goes back");
await press(c, "7");
await sleep(450);
// Two keys in quick succession: each lands on its own question.
await press(c, "5");
await sleep(60);
await press(c, "6");
await sleep(500);
s = await state();
assert.equal(s.count, "6 of 6");
await press(c, "9");
await sleep(800);
s = await state();
assert.equal(s.done, "All done for today");
assert.match(s.where, /Saved to a new daily note, /);
assert.deepEqual(s.summary, ["Set clear goals8", "Make progress toward my goals10", "Find meaning7", "Be happy5", "Build positive relationships6", "Be fully engaged9"]);
log("closing screen:", s.done, "|", s.where);
f = await fm(days.today);
assert.deepEqual(f, { goals: 8, progress: 10, meaning: 7, happy: 5, relationships: 6, engaged: 9 });
const raw = await text(days.today);
assert.match(raw, /^---\ngoals: 8\nprogress: 10\nmeaning: 7\nhappy: 5\nrelationships: 6\nengaged: 9\n---\n?$/);
log("note on disk:\n" + raw);

// Enter on the closing screen presses the focused "See your charts" button: it closes and opens the review tab.
await press(c, "Enter");
await sleep(800);
const view = await c.ev(`const v = app.workspace.getLeavesOfType('daily-questions-review')[0]?.view; return v ? { cards: v.contentEl.querySelectorAll('.dq-card').length, svgs: v.contentEl.querySelectorAll('.dq-chart svg').length, first: v.contentEl.querySelector('.dq-card-num')?.textContent, modal: !!document.querySelector('.dq-modal') } : null;`);
assert.deepEqual(view, { cards: 6, svgs: 6, first: "8.0", modal: false });
log("Enter → See your charts → review tab with 6 charts");

// Again: today's scores come back pre-filled, and a pick replaces them.
await c.ev(`app.commands.executeCommandById('daily-questions:answer-today'); await new Promise((r) => setTimeout(r, 400)); return 1;`);
s = await state();
assert.equal(s.count, "1 of 6");
assert.equal(s.selected, "8");
assert.equal(s.answeredDots, 6);
assert.equal(s.skip, "Next");
await press(c, "3");
await sleep(500);
f = await fm(days.today);
assert.equal(f.goals, 3);
log("pre-filled on reopen; 3 replaced 8");

// Yesterday, with the ◀ button.
await c.ev(`[...document.querySelectorAll('.dq-modal')].pop().querySelector('.dq-day-btn[aria-label="Previous day"]').click(); await new Promise((r) => setTimeout(r, 350)); return 1;`);
s = await state();
assert.equal(s.day, "Yesterday");
assert.equal(s.sentence, "Did I do my best to set clear goals yesterday?");
assert.equal(s.answeredDots, 0);
await press(c, "6");
await sleep(500);
f = await fm(days.yesterday);
assert.deepEqual(f, { goals: 6 });
log("◀ to yesterday; 6 saved to", days.yesterday);
await c.ev(`[...document.querySelectorAll('.dq-modal')].pop().querySelector('.dq-day-btn[aria-label="Next day"]').click(); await new Promise((r) => setTimeout(r, 350)); return 1;`);
s = await state();
assert.equal(s.day, "Today");
assert.equal(s.selected, "3"); // today is all answered, so it opens on question 1 with its 3
log("▶ back to today:", s.sentence, "selected", s.selected);

const notices0 = await c.ev(`return document.querySelectorAll('.notice').length;`);
await press(c, "Escape");
await sleep(500);
const notice = await c.ev(`return [...document.querySelectorAll('.notice')].map((n) => n.textContent);`);
assert.ok(!(await state()));
log("Escape closes; notice:", notice.slice(notices0));

console.log("\nflow passed");
c.close();
