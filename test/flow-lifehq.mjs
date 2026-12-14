// node test/flow-lifehq.mjs <port> : in the copy of LifeHQ's daily notes, saves a score into a new note made from LifeHQ's
// template, then changes a score in an existing note and checks nothing else in it moved.
import assert from "node:assert/strict";
import { connect, press, sleep } from "./lib.mjs";
const c = await connect(process.argv[2]);
await c.run("guard.js");
await c.call("Emulation.setFocusEmulationEnabled", { enabled: true });
const log = (...a) => console.log("ok ", ...a);
const read = (p) => c.ev(`const f = app.vault.getAbstractFileByPath(${JSON.stringify(p)}); return f ? await app.vault.read(f) : null;`);
const modal = () => c.ev(`const m = [...document.querySelectorAll('.dq-modal')].pop(); return m && m.isConnected ? { sentence: m.querySelector('.dq-sentence')?.textContent, day: m.querySelector('.dq-day-main').textContent, selected: m.querySelector('.dq-num.is-selected')?.textContent ?? null, count: m.querySelector('.dq-count').textContent } : null;`);
const todayPath = "Daily Notes/" + new Date().toISOString().slice(0, 10) + ".md";
await c.ev(`const f = app.vault.getAbstractFileByPath(${JSON.stringify(todayPath)}); if (f) await app.vault.delete(f); for (const b of document.querySelectorAll('.dq-modal .modal-header-button')) b.click(); document.querySelectorAll('.dq-test-settings').forEach((m) => m.remove()); await new Promise((r) => setTimeout(r, 250)); return 1;`);

await c.ev(`app.commands.executeCommandById('daily-questions:answer-today'); await new Promise((r) => setTimeout(r, 400)); return 1;`);
let s = await modal();
assert.equal(s.sentence, "Did I do my best to grow spiritually today?");
assert.equal(s.count, "1 of 7");
await press(c, "8");
await sleep(700);
let t = await read(todayPath);
const tpl = await read("Templates/Daily Notes Template.md");
assert.ok(t, "today's note was made");
assert.match(t, /^---\nspiritual: 8\nwife:\s*\nkids:\s*\nfriend:\s*\nlearn:\s*\ncreate:\s*\nexercise:\s*\nreading: false\nwriting: false\nplanning: false\n---\n/);
assert.ok(t.includes('<div data-timeline="345"></div>'));
assert.ok(t.includes("dv.date('2026-12-11')") && !t.includes("{{"));
// Apart from the score and the filled-in dates, it's the template, line for line.
assert.equal(t.split("\n").length, tpl.split("\n").length);
log("new note from LifeHQ's template, with spiritual: 8 and the rest of the template intact");
await press(c, "Escape");
await sleep(400);

// An existing note: Nov 30 has spiritual 8. Go back 11 days with the ◀ button.
const before = await read("Daily Notes/2026-11-30.md");
await c.ev(`app.commands.executeCommandById('daily-questions:answer-today'); await new Promise((r) => setTimeout(r, 400)); const m = [...document.querySelectorAll('.dq-modal')].pop(); for (let i = 0; i < 11; i++) { m.querySelector('.dq-day-btn[aria-label="Previous day"]').click(); await new Promise((r) => setTimeout(r, 40)); } await new Promise((r) => setTimeout(r, 300)); return 1;`);
s = await modal();
assert.equal(s.day, "Mon, Nov 30");
assert.equal(s.sentence, "Did I do my best to grow spiritually on Nov 30?");
assert.equal(s.selected, "8");
await press(c, "9");
await sleep(600);
const after = await read("Daily Notes/2026-11-30.md");
const diff = before.split("\n").map((l, i) => [l, after.split("\n")[i]]).filter(([a, b]) => a !== b);
// Close first (closing re-checks the notes it wrote), then put the note back for the next run.
const restore = async () => { await press(c, "Escape"); await sleep(600); await c.ev(`await app.vault.modify(app.vault.getAbstractFileByPath("Daily Notes/2026-11-30.md"), ${JSON.stringify(before)}); return 1;`); };
if (JSON.stringify(diff) !== JSON.stringify([["spiritual: 8", "spiritual: 9"]])) await restore();
assert.deepEqual(diff, [["spiritual: 8", "spiritual: 9"]]);
log("Nov 30 pre-filled with 8; 9 replaced it and nothing else in the note changed");
s = await modal();
assert.equal(s.sentence, "Did I do my best to love my wife on Nov 30?");
assert.equal(s.selected, "9"); // Nov 30's note has wife: 9
await restore();
console.log("\nLifeHQ flow passed");
c.close();
