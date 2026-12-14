// node test/screens.mjs <port> <outdir> [light] : the README screenshots, at 1204 x 642, saved at 1x (half the 2x capture).
// Run in the demo vault (made-up scores); it answers today's questions, so today's note there is replaced.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { connect, press, sleep } from "./lib.mjs";
const [port, outdir, mode] = process.argv.slice(2);
const light = mode === "light";
fs.mkdirSync(outdir, { recursive: true });
const c = await connect(port);
await c.run("guard.js");
await c.call("Emulation.setFocusEmulationEnabled", { enabled: true });
await c.ev(`window.__theme = '${light ? "light" : "dark"}'; return 1;`);
await c.run("theme.js");
await c.ev(`const w = window.require('@electron/remote').getCurrentWindow(); w.setSize(1204, 642); w.setOpacity(0.01); app.workspace.leftSplit.expand(); app.workspace.rightSplit.collapse(); return 1;`);
const tag = light ? "light" : "dark";
const shot = async (name) => {
	await sleep(500);
	const s = await c.call("Page.captureScreenshot", { format: "png" });
	const f = `${outdir}/${name}-${tag}.png`;
	fs.writeFileSync(f, Buffer.from(s.data, "base64"));
	execFileSync("sips", ["--resampleWidth", "1204", f, "--out", f], { stdio: "ignore" });
	console.log(f);
};
const close = `for (const b of document.querySelectorAll('.dq-modal .modal-header-button')) b.click(); document.querySelectorAll('.dq-test-settings').forEach((m) => m.remove()); await new Promise((r) => setTimeout(r, 300));`;
try {
	await c.ev(`${close} const p = app.plugins.plugins['daily-questions']; const f = app.vault.getAbstractFileByPath(p.store.pathFor(window.moment().format('YYYY-MM-DD'))); if (f) await app.vault.delete(f); await p.openReview(); await new Promise((r) => setTimeout(r, 300)); const v = app.workspace.getLeavesOfType('daily-questions-review')[0].view; v.contentEl.querySelectorAll('.dq-seg-btn')[1].click(); return 1;`);
	await c.ev(`await app.plugins.plugins['daily-questions'].ask(); return 1;`);
	await sleep(400);
	for (const k of ["8", "7"]) { await press(c, k); await sleep(450); }
	await shot("1-question");
	for (const k of ["9", "6", "8", "7"]) { await press(c, k); await sleep(450); }
	await shot("2-saved");
	await press(c, "Enter"); // See your charts
	await sleep(900);
	await c.ev(`const v = app.workspace.getLeavesOfType('daily-questions-review')[0].view; v.contentEl.scrollTop = 0; return 1;`);
	await shot("3-review-month");
	if (!light) {
		for (const [i, name] of [[0, "4-review-week"], [3, "5-review-year"]]) {
			await c.ev(`const v = app.workspace.getLeavesOfType('daily-questions-review')[0].view; v.contentEl.querySelectorAll('.dq-seg-btn')[${i}].click(); v.contentEl.scrollTop = 0; return 1;`);
			await sleep(700);
			await shot(name);
		}
		await c.ev(`const v = app.workspace.getLeavesOfType('daily-questions-review')[0].view; v.contentEl.querySelectorAll('.dq-seg-btn')[1].click(); v.contentEl.scrollTop = 0; return 1;`);
	}
	await c.run("settings.js");
	await shot("6-settings");
	await c.ev(`${close} return 1;`);
} finally {
	await c.ev(`window.require('@electron/remote').getCurrentWindow().setOpacity(0); return 1;`);
	c.close();
}
