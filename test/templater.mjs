// node test/templater.mjs <port> : in a vault where Templater runs on new files and the daily note template takes 1.5 s,
// two quick scores must both survive Templater rewriting the new note. Run once with the plugin's wait for Templater,
// and once with it switched off, to show the wait (and the check on closing) are what keep the scores.
import assert from "node:assert/strict";
import { connect, press, sleep } from "./lib.mjs";
const c = await connect(process.argv[2]);
await c.run("guard.js");
await c.call("Emulation.setFocusEmulationEnabled", { enabled: true });
const read = (p) => c.ev(`const f = app.vault.getAbstractFileByPath(${JSON.stringify(p)}); return f ? await app.vault.read(f) : null;`);
const fm = (t) => t?.split("---")[1] ?? "";
async function run(day, wait) {
	const path = `Journal/Daily/${day}.md`;
	await c.ev(`const f = app.vault.getAbstractFileByPath(${JSON.stringify(path)}); if (f) await app.vault.delete(f); const s = app.plugins.plugins['daily-questions'].store; s.__orig = s.__orig ?? s.templaterOnCreate; s.templaterOnCreate = ${wait} ? s.__orig : () => false; await app.plugins.plugins['daily-questions'].ask('${day}'); await new Promise((r) => setTimeout(r, 300)); return 1;`);
	await press(c, "8");
	await sleep(500);
	await press(c, "7");
	await sleep(3200); // Templater: 300 ms delay + 1.5 s template
	const open = await read(path);
	await press(c, "Escape");
	await sleep(900);
	const closed = await read(path);
	return { open, closed };
}
const withWait = await run("2026-12-06", true);
console.log("WITH the wait, while the questions are still open:\n" + withWait.open);
assert.match(fm(withWait.open), /goals: 8/);
assert.match(fm(withWait.open), /progress: 7/);
assert.match(withWait.open, new RegExp("weekday: " + new Date().toLocaleDateString("en-US", { weekday: "long" })));
assert.match(withWait.open, /# Sunday, December 6/);
assert.match(withWait.open, /Written by Templater at \d\d:\d\d\./);
console.log("ok  both scores and Templater's output are in the note");
const noWait = await run("2026-12-07", false);
console.log("WITHOUT the wait, while open:", JSON.stringify(fm(noWait.open)), "\nafter closing:", JSON.stringify(fm(noWait.closed)));
assert.match(fm(noWait.closed), /goals: 8/);
assert.match(fm(noWait.closed), /progress: 7/);
console.log("ok  even without the wait, the check on closing puts back what Templater wrote over");
await c.ev(`const s = app.plugins.plugins['daily-questions'].store; s.templaterOnCreate = s.__orig; return 1;`);
c.close();
