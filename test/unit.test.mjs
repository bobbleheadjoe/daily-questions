// node test/unit.test.mjs : checks the parts of Daily Questions that don't need Obsidian running.
import { build } from "esbuild";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dq-test-"));
const out = path.join(dir, "bundle.mjs");
const src = (f) => JSON.stringify(path.resolve("src", f));
fs.writeFileSync(path.join(dir, "entry.ts"), ["questions.ts", "scores.ts", "dates.ts", "store.ts", "ask.ts"].map((f) => `export * from ${src(f)};`).join("\n"));
await build({ entryPoints: [path.join(dir, "entry.ts")], bundle: true, format: "esm", platform: "node", outfile: out, alias: { obsidian: path.resolve("test/obsidian-stub.mjs") }, nodePaths: [path.resolve("node_modules")], logLevel: "silent" });
const m = await import(pathToFileURL(out).href);
const moment = (await import(pathToFileURL(path.resolve("node_modules/moment/moment.js")).href)).default;
let n = 0;
const test = (name, fn) => { fn(); n++; console.log("ok  " + name); };

const LIFEHQ_TEMPLATE = fs.readFileSync(new URL("./fixtures/lifehq-template.md", import.meta.url), "utf8");

test("the defaults are Goldsmith's six, word for word", () => {
	assert.deepEqual(m.GOLDSMITH.map((q) => [q.key, q.text]), [
		["goals", "set clear goals"], ["progress", "make progress toward my goals"], ["meaning", "find meaning"],
		["happy", "be happy"], ["relationships", "build positive relationships"], ["engaged", "be fully engaged"],
	]);
	assert.equal(m.LIFEHQ.length, 7);
});

test("frontmatterEntries reads keys without parsing YAML", () => {
	const e = m.frontmatterEntries("---\nspiritual:\nwife: \ncreated: {{date}}\ntags:\n  - daily\nreading: false\n\"odd key\": ''\n---\nbody: 5\n");
	assert.deepEqual(e.map((x) => [x.key, x.empty]), [["spiritual", true], ["wife", true], ["created", false], ["tags", false], ["reading", false], ["odd key", true]]);
	assert.deepEqual(m.frontmatterEntries("no frontmatter\nkey:\n"), []);
	assert.deepEqual(m.frontmatterEntries("---\nkey:\nnever closed\n"), []);
	assert.deepEqual(m.frontmatterEntries("﻿---\r\nkey:\r\n---\r\n").map((x) => x.key), ["key"]);
});

test("LifeHQ's real template is recognised; others aren't", () => {
	assert.equal(m.looksLikeLifeHQ(LIFEHQ_TEMPLATE), true);
	assert.equal(m.defaultQuestions(LIFEHQ_TEMPLATE).source, "lifehq");
	assert.deepEqual(m.defaultQuestions(LIFEHQ_TEMPLATE).questions.map((q) => q.key), ["spiritual", "wife", "kids", "friend", "learn", "create", "exercise"]);
	// Two keys isn't enough, filled-in keys don't count, and no template at all means Goldsmith.
	assert.equal(m.looksLikeLifeHQ("---\nspiritual:\nwife:\n---\n"), false);
	assert.equal(m.looksLikeLifeHQ("---\nspiritual: 8\nwife: 9\nkids: 7\n---\n"), false);
	assert.equal(m.looksLikeLifeHQ("---\nkids:\nlearn:\nexercise:\n---\n"), true);
	assert.equal(m.defaultQuestions(null).source, "goldsmith");
	assert.equal(m.defaultQuestions("").source, "goldsmith");
	// The defaults are copies: editing them doesn't change the built-in list.
	m.defaultQuestions(null).questions[0].text = "changed";
	assert.equal(m.GOLDSMITH[0].text, "set clear goals");
});

test("questionsFromTemplate takes the empty properties, in order, keeping known wording", () => {
	const qs = m.questionsFromTemplate(LIFEHQ_TEMPLATE, []);
	assert.deepEqual(qs.map((q) => q.key), ["spiritual", "wife", "kids", "friend", "learn", "create", "exercise"]);
	assert.equal(qs[1].text, "love my wife");
	const mine = m.questionsFromTemplate("---\ntags:\ncreated:\nread_bible:\nbeKind:\nwife:\nwalk: \n---\n", [{ key: "wife", text: "cherish Sarah" }], (k) => k !== "walk");
	assert.deepEqual(mine, [{ key: "read_bible", text: "read bible" }, { key: "beKind", text: "be kind" }, { key: "wife", text: "cherish Sarah" }]);
});

test("property names: problems, suggestions and cleaning", () => {
	assert.equal(m.keyProblem("goals"), null);
	assert.equal(m.keyProblem("bible-reading_2"), null);
	assert.ok(m.keyProblem(""));
	assert.ok(m.keyProblem(" goals"));
	assert.ok(m.keyProblem("a:b"));
	assert.ok(m.keyProblem("#tag"));
	assert.ok(m.keyProblem("goals", ["goals"]));
	assert.equal(m.suggestKey("read the Bible"), "bible");
	assert.equal(m.suggestKey("be fully engaged"), "engaged");
	assert.equal(m.suggestKey("exercise", ["exercise"]), "exercise-2");
	assert.equal(m.suggestKey("Café time"), "time");
	assert.equal(m.suggestKey("be"), "be");
	assert.equal(m.cleanText("Did I do my best to read the Bible today?"), "read the Bible");
	assert.equal(m.cleanText("exercise."), "exercise");
	assert.equal(m.sentence("set clear goals", "yesterday"), "Did I do my best to set clear goals yesterday?");
	assert.equal(m.capitalize("be happy"), "Be happy");
});

test("toScore accepts numbers and numbers written as text", () => {
	assert.equal(m.toScore(8), 8);
	assert.equal(m.toScore("8"), 8);
	assert.equal(m.toScore(" 7.5 "), 7.5);
	assert.equal(m.toScore("6,5"), 6.5);
	assert.equal(m.toScore("9/10"), 9);
	assert.equal(m.toScore(["7"]), 7);
	assert.equal(m.toScore(0), 0);
	assert.equal(m.toScore(10), 10);
	for (const bad of [11, -1, "", "eight", "8 out of 10", true, false, null, undefined, {}, ["7", "8"], NaN, "2026-12-11"]) assert.equal(m.toScore(bad), null, String(bad));
});

test("day keys and windows", () => {
	assert.equal(m.addDays("2026-12-01", -1), "2026-11-30");
	assert.equal(m.addDays("2026-03-07", 1), "2026-03-08"); // across a DST change in the US
	assert.equal(m.daysBetween("2026-03-01", "2026-03-31"), 30);
	assert.deepEqual(m.rangeWindow("week", "2026-12-11"), { start: "2026-12-05", end: "2026-12-11", unit: "day" });
	assert.deepEqual(m.rangeWindow("month", "2026-12-11"), { start: "2026-11-12", end: "2026-12-11", unit: "day" });
	assert.equal(m.rangeWindow("quarter", "2026-12-11").start, "2026-09-12");
	assert.equal(m.rangeWindow("year", "2026-12-11").start, "2026-01-01");
	assert.equal(m.rangeWindow("year", "2026-03-31").start, "2025-04-01");
	assert.deepEqual(m.previousWindow("week", "2026-12-11"), { start: "2026-11-28", end: "2026-12-04" });
});

test("buildSeries cuts each range into the right bars", () => {
	const s = new Map([["2026-12-11", 8], ["2026-12-10", 6], ["2026-12-01", 10], ["2026-11-12", 4], ["2026-11-11", 1], ["2026-01-15", 9], ["2025-12-31", 2]]);
	const week = m.buildSeries(s, "week", "2026-12-11");
	assert.equal(week.buckets.length, 7);
	assert.deepEqual(week.buckets.slice(-2).map((b) => b.value), [6, 8]);
	assert.equal(week.average, 7);
	assert.equal(week.count, 2);
	const month = m.buildSeries(s, "month", "2026-12-11");
	assert.equal(month.buckets.length, 30);
	assert.equal(month.days, 30);
	assert.equal(month.count, 4); // 11-12 is in, 11-11 isn't
	const q = m.buildSeries(s, "quarter", "2026-12-11");
	assert.equal(q.buckets.length, 13);
	assert.equal(q.buckets.at(-1).end, "2026-12-11");
	assert.equal(q.days, 91);
	const y = m.buildSeries(s, "year", "2026-12-11");
	assert.equal(y.buckets.length, 12);
	assert.equal(y.buckets[0].start, "2026-01-01");
	assert.equal(y.buckets[0].value, 9);
	assert.equal(y.buckets[11].start, "2026-12-01");
	assert.equal(y.buckets[11].end, "2026-12-11");
	assert.equal(y.buckets[11].value, 8);
	assert.equal(y.count, 6);
	const none = m.buildSeries(new Map(), "week", "2026-12-11");
	assert.equal(none.average, null);
	assert.ok(none.buckets.every((b) => b.value === null && b.count === 0));
});

test("streak keeps going until today is answered", () => {
	const a = new Set(["2026-12-10", "2026-12-09", "2026-12-08", "2026-12-06"]);
	assert.equal(m.streak(a, "2026-12-11"), 3);
	a.add("2026-12-11");
	assert.equal(m.streak(a, "2026-12-11"), 4);
	assert.equal(m.streak(new Set(), "2026-12-11"), 0);
	assert.equal(m.streak(new Set(["2026-12-09"]), "2026-12-11"), 0);
});

test("fmt", () => {
	assert.equal(m.fmt(7.25), "7.3");
	assert.equal(m.fmt(8), "8");
	assert.equal(m.fmt(7.96), "8");
	assert.equal(m.fmt(null), "–");
	assert.equal(m.fmtAvg(8), "8.0");
	assert.equal(m.fmtAvg(7.25), "7.3");
	assert.equal(m.fmtAvg(null), "–");
});

test("daily note paths, both ways", () => {
	const lifehq = { folder: "Daily Notes", format: "YYYY-MM-DD", template: "Templates/Daily Notes Template", source: "periodic-notes" };
	const root = { folder: "", format: "YYYY-MM-DD", template: "", source: "default" };
	const nested = { folder: "Journal", format: "YYYY/MM/YYYY-MM-DD dddd", template: "", source: "daily-notes" };
	const d = moment("2026-12-11", "YYYY-MM-DD");
	assert.equal(m.notePath(lifehq, d), "Daily Notes/2026-12-11.md");
	assert.equal(m.notePath(root, d), "2026-12-11.md");
	assert.equal(m.notePath(nested, d), "Journal/2026/12/2026-12-11 Friday.md");
	assert.equal(m.dayOfPath("Daily Notes/2026-12-11.md", lifehq), "2026-12-11");
	assert.equal(m.dayOfPath("Other/2026-12-11.md", lifehq), null);
	assert.equal(m.dayOfPath("Daily Notes/2026-12-11 notes.md", lifehq), null);
	assert.equal(m.dayOfPath("Daily Notes/2026-13-01.md", lifehq), null);
	assert.equal(m.dayOfPath("Daily Notes/2026-12-11.canvas", lifehq), null);
	assert.equal(m.dayOfPath("2026-12-11.md", root), "2026-12-11");
	assert.equal(m.dayOfPath("Journal/2026/12/2026-12-11 Friday.md", nested), "2026-12-11");
	assert.equal(m.dayOfPath("Meeting notes.md", root), null);
});

test("fillTemplate fills the tokens the daily notes plugins fill, and leaves Templater's alone", () => {
	const d = moment("2026-12-11", "YYYY-MM-DD");
	const now = moment("2026-12-12 09:05", "YYYY-MM-DD HH:mm");
	const t = "---\ncreated: {{date}} {{time}}\n---\n# {{title}}\nDay {{date:DDD}} · {{DATE:MM}}/{{Date:DD}} · {{time:HH:mm}}\n{{yesterday}} / {{tomorrow}} / {{date+1d:ddd}} / {{date-1w:YYYY-MM-DD}}\n<% tp.date.now() %>";
	assert.equal(m.fillTemplate(t, d, "YYYY-MM-DD", now), "---\ncreated: 2026-12-11 09:05\n---\n# 2026-12-11\nDay 345 · 12/11 · 09:05\n2026-12-10 / 2026-12-12 / Sat / 2026-12-04\n<% tp.date.now() %>");
	// LifeHQ's own template comes out with this day's date everywhere, and nothing left in braces.
	const filled = m.fillTemplate(LIFEHQ_TEMPLATE, d, "YYYY-MM-DD", now);
	assert.ok(!/{{/.test(filled));
	assert.ok(filled.includes('data-timeline="345"'));
	assert.ok(filled.includes("dv.date('2026-12-11')"));
	assert.ok(filled.includes('.month == "12"') && filled.includes('.day == "11"') && filled.includes('.year != "2026"'));
});

test("matchKey finds a property whatever its case", () => {
	assert.equal(m.matchKey({ wife: 8 }, "wife"), "wife");
	assert.equal(m.matchKey({ Wife: 8 }, "wife"), "Wife");
	assert.equal(m.matchKey({ kids: 8 }, "wife"), null);
	assert.equal(m.matchKey(null, "wife"), null);
});

test("whenWord", () => {
	assert.equal(m.whenWord("2026-12-11", "2026-12-11"), "today");
	assert.equal(m.whenWord("2026-12-10", "2026-12-11"), "yesterday");
	assert.equal(m.whenWord("2026-12-08", "2026-12-11"), "on Tuesday");
	assert.equal(m.whenWord("2026-12-01", "2026-12-11"), "on Dec 1");
});

console.log(`\n${n} tests passed`);
fs.rmSync(dir, { recursive: true, force: true });
