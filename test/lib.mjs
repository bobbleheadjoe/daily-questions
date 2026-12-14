// Talking to the hidden test Obsidian over the Chrome DevTools protocol.
import fs from "node:fs";
export async function connect(port) {
	let targets = [];
	for (let i = 0; i < 60; i++) {
		try { targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); if (targets.some((t) => t.type === "page")) break; } catch {}
		await new Promise((r) => setTimeout(r, 500));
	}
	const page = targets.find((t) => t.type === "page" && t.url.includes("index.html")) ?? targets.find((t) => t.type === "page");
	const ws = new WebSocket(page.webSocketDebuggerUrl);
	await new Promise((r) => ws.addEventListener("open", r));
	let id = 0;
	const call = (method, params = {}) => new Promise((res) => {
		const my = ++id;
		const h = (e) => { const m = JSON.parse(e.data); if (m.id === my) { ws.removeEventListener("message", h); res(m.result ?? m); } };
		ws.addEventListener("message", h);
		ws.send(JSON.stringify({ id: my, method, params }));
	});
	const ev = async (body) => {
		const r = await call("Runtime.evaluate", { expression: `(async () => { ${body} })()`, awaitPromise: true, returnByValue: true });
		if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
		return r.result.value;
	};
	const run = (file) => ev(fs.readFileSync(new URL(`./js/${file}`, import.meta.url), "utf8"));
	return { call, ev, run, close: () => ws.close() };
}

const KEYS = { ArrowLeft: 37, ArrowRight: 39, Enter: 13, Escape: 27, Tab: 9, " ": 32 };
/** A real key press inside the page (not the OS): keyDown, then keyUp. */
export async function press(c, key, modifiers = 0) {
	const digit = /^\d$/.test(key);
	const code = digit ? `Digit${key}` : key === " " ? "Space" : key;
	const vk = digit ? 48 + Number(key) : KEYS[key];
	const text = digit ? key : key === "Enter" ? "\r" : key === " " ? " " : undefined;
	await c.call("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", key, code, windowsVirtualKeyCode: vk, text, modifiers });
	await c.call("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode: vk, modifiers });
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
