// node test/keyboard.mjs <port> : uses the questions and the review tab with the keyboard only (Tab, Space, Enter, arrows, Escape).
import assert from "node:assert/strict";
import { connect, press, sleep } from "./lib.mjs";
const c = await connect(process.argv[2]);
await c.run("guard.js");
await c.call("Emulation.setFocusEmulationEnabled", { enabled: true });
const log = (...a) => console.log("ok ", ...a);
const active = () => c.ev(`const a = document.activeElement; return a ? (a.getAttribute('aria-label') || (a.classList.contains('dq-stage') ? 'dq-stage' : a.textContent.trim()) || a.className) : null;`);
const st = () => c.ev(`const m = [...document.querySelectorAll('.dq-modal')].pop(); return m?.isConnected ? { q: m.querySelector('.dq-sentence')?.textContent ?? null, count: m.querySelector('.dq-count').textContent, done: m.querySelector('.dq-done-title')?.textContent ?? null, day: m.querySelector('.dq-day-main').textContent } : null;`);
// A day with no note in either test vault; the note this makes is deleted at the end.
const day = "2026-12-05";
const path = await c.ev(`return app.plugins.plugins['daily-questions'].store.pathFor('${day}');`);
const cleanup = () => c.ev(`await new Promise((r) => setTimeout(r, 500)); const f = app.vault.getAbstractFileByPath('${path}'); if (f) await app.vault.delete(f); return 1;`);
await cleanup();
await c.ev(`for (const b of document.querySelectorAll('.dq-modal .modal-header-button')) b.click(); document.querySelectorAll('.dq-test-settings').forEach((m) => m.remove()); await new Promise((r) => setTimeout(r, 250)); await app.plugins.plugins['daily-questions'].ask('${day}'); await new Promise((r) => setTimeout(r, 400)); return 1;`);
assert.equal(await active(), "dq-stage", "at open the focus rests on the question");
const order = [];
for (let i = 0; i < 16; i++) {
	await press(c, "Tab");
	order.push(await active());
}
console.log("Tab order:", order.join(" → "));
assert.ok(order.includes("Previous day") && order.includes("7 out of 10") && /Skip|Next/.test(order.join(" ")));
// Shift+Tab back to "7", then Space presses it.
await c.ev(`[...document.querySelectorAll('.dq-modal')].pop().querySelectorAll('.dq-num')[6].focus(); return 1;`);
const s0 = await st();
const num = (x) => parseInt(x.count, 10);
await press(c, " ");
await sleep(450);
let s = await st();
assert.notEqual(s.q, s0.q);
assert.equal(num(s), num(s0) + 1);
const afterSpace = await active();
log(`Space on a focused “7” scored it and moved on; focus is now on “${afterSpace}”, not a number`);
assert.equal(afterSpace, "dq-stage");
await press(c, "Enter"); // nothing focused in particular: Enter moves on
await sleep(300);
s = await st();
assert.equal(num(s), num(s0) + 2);
log("Enter moves on when no button has focus");
// Tab to Previous day and press Enter: yesterday.
await c.ev(`[...document.querySelectorAll('.dq-modal')].pop().querySelector('.dq-day-btn').focus(); return 1;`);
await press(c, "Enter");
await sleep(400);
s = await st();
assert.equal(s.day, "Fri, Dec 4");
log("Enter on ◀ switches to the day before");
await press(c, "Escape");
await sleep(400);
assert.equal(await st(), null);
log("Escape closes");
await cleanup();

// The review tab: Tab reaches the range buttons and Answer today; Enter switches range.
await c.ev(`await app.plugins.plugins['daily-questions'].openReview(); await new Promise((r) => setTimeout(r, 400)); const v = app.workspace.getLeavesOfType('daily-questions-review')[0].view; v.contentEl.querySelector('.dq-seg-btn').focus(); return 1;`);
await press(c, "Tab");
await press(c, "Enter");
await sleep(400);
const range = await c.ev(`return app.plugins.plugins['daily-questions'].settings.range;`);
assert.equal(range, "month");
for (let i = 0; i < 3; i++) await press(c, "Tab"); // Quarter, Year, Answer today
assert.match(await active(), /^(Answer|Edit) today$/);
await press(c, "Enter");
await sleep(400);
s = await st();
assert.ok(s && s.q);
log("review tab: Tab + Enter picks a range, and reaches Answer today, which opens the questions");
await press(c, "Escape");
await sleep(300);
console.log("\nkeyboard passed");
c.close();
