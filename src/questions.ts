/**
 * The questions themselves, and the pure helpers that pick, word and name them.
 * Nothing here touches Obsidian, so it's all unit-tested in test/unit.test.mjs.
 */

export interface Question {
	/** What follows "Did I do my best to", e.g. "set clear goals". */
	text: string;
	/** The property the score is saved under in the daily note, e.g. "goals". */
	key: string;
}

/** Marshall Goldsmith's six "engaging questions" from Triggers, in his words. */
export const GOLDSMITH: Question[] = [
	{ text: "set clear goals", key: "goals" },
	{ text: "make progress toward my goals", key: "progress" },
	{ text: "find meaning", key: "meaning" },
	{ text: "be happy", key: "happy" },
	{ text: "build positive relationships", key: "relationships" },
	{ text: "be fully engaged", key: "engaged" },
];

/** LifeHQ's seven, worded as in LifeHQ's Journaling deep dive. */
export const LIFEHQ: Question[] = [
	{ text: "grow spiritually", key: "spiritual" },
	{ text: "love my wife", key: "wife" },
	{ text: "love my kids", key: "kids" },
	{ text: "be a good friend", key: "friend" },
	{ text: "learn something", key: "learn" },
	{ text: "create something", key: "create" },
	{ text: "exercise", key: "exercise" },
];

const KNOWN_WORDING = new Map<string, string>([...GOLDSMITH, ...LIFEHQ].map((q) => [q.key, q.text]));

export function cloneQuestions(qs: Question[]): Question[] {
	return qs.map((q) => ({ text: q.text, key: q.key }));
}

export interface FrontmatterEntry {
	key: string;
	/** The raw text after the colon, trimmed. Empty when the key has no value on its line. */
	value: string;
	/** True when the key has nothing under it either (no list items or nested lines). */
	empty: boolean;
}

/**
 * The top-level keys of a note's frontmatter, read line by line.
 * Templates often hold things like `{{date}}` that aren't valid YAML, so this doesn't parse YAML.
 */
export function frontmatterEntries(text: string): FrontmatterEntry[] {
	const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
	if (lines[0]?.trim() !== "---") return [];
	const out: FrontmatterEntry[] = [];
	for (let i = 1; i < lines.length; i++) {
		const line = lines[i];
		if (/^(---|\.\.\.)\s*$/.test(line)) return out;
		if (!line.trim() || /^\s/.test(line) || line.startsWith("#") || line.startsWith("-")) {
			// An indented line or list item belongs to the key above it.
			if (out.length && line.trim() && !line.trim().startsWith("#")) out[out.length - 1].empty = false;
			continue;
		}
		const m = /^("([^"]+)"|'([^']+)'|([^:]+?))\s*:(?:\s+(.*)|\s*)$/.exec(line);
		if (!m) continue;
		const key = (m[2] ?? m[3] ?? m[4] ?? "").trim();
		const value = (m[5] ?? "").trim();
		const blank = value === "" || value === '""' || value === "''" || value === "null" || value === "~";
		out.push({ key, value, empty: blank });
	}
	// No closing fence: not frontmatter.
	return [];
}

/** True when a daily note template looks like LifeHQ's: at least 3 of its 7 question keys, left empty. */
export function looksLikeLifeHQ(templateText: string): boolean {
	const empty = new Set(frontmatterEntries(templateText).filter((e) => e.empty).map((e) => e.key));
	return LIFEHQ.filter((q) => empty.has(q.key)).length >= 3;
}

/** The questions a new install starts with: LifeHQ's if the template is LifeHQ's, Goldsmith's otherwise. */
export function defaultQuestions(templateText: string | null): { questions: Question[]; source: "lifehq" | "goldsmith" } {
	if (templateText && looksLikeLifeHQ(templateText)) return { questions: cloneQuestions(LIFEHQ), source: "lifehq" };
	return { questions: cloneQuestions(GOLDSMITH), source: "goldsmith" };
}

/** Keys that are never Daily Questions even when a template leaves them empty. */
const NOT_QUESTIONS = new Set([
	"tags", "tag", "aliases", "alias", "cssclasses", "cssclass", "title", "date", "day", "created", "creation", "updated",
	"modified", "type", "status", "category", "categories", "publish", "permalink", "banner", "banner_icon", "cover",
	"image", "source", "url", "link", "author", "up", "parent", "related", "description", "summary", "week", "month",
	"year", "quarter", "location", "weather", "people", "project", "projects", "area", "areas", "topics", "topic",
]);

/** "bible_reading" or "bibleReading" → "bible reading". */
export function humanize(key: string): string {
	return key
		.replace(/([a-z])([A-Z])/g, "$1 $2")
		.replace(/[-_]+/g, " ")
		.replace(/\s+/g, " ")
		.trim()
		.toLowerCase();
}

/**
 * The questions a daily note template asks: its empty properties, in order.
 * Keeps the wording of any question you already have for the same property.
 * `isScoreKey` lets the caller drop keys whose values in existing notes aren't scores (dates, text, true/false).
 */
export function questionsFromTemplate(
	templateText: string,
	current: Question[],
	isScoreKey: (key: string) => boolean = () => true,
): Question[] {
	const mine = new Map(current.map((q) => [q.key, q.text]));
	const seen = new Set<string>();
	const out: Question[] = [];
	for (const e of frontmatterEntries(templateText)) {
		if (!e.empty || seen.has(e.key) || NOT_QUESTIONS.has(e.key.toLowerCase())) continue;
		if (!validKey(e.key) || !isScoreKey(e.key)) continue;
		seen.add(e.key);
		out.push({ key: e.key, text: mine.get(e.key) ?? KNOWN_WORDING.get(e.key) ?? humanize(e.key) });
	}
	return out;
}

/** Null if `key` works as a property name, otherwise why it doesn't. */
export function keyProblem(key: string, others: string[] = []): string | null {
	const k = key.trim();
	if (!k) return "Give it a property name.";
	if (k !== key) return "Property names can't start or end with a space.";
	if (/[:#[\]{}|,"'`]/.test(k) || k.startsWith("-") || k.startsWith("!") || k.startsWith("&") || k.startsWith("*")) {
		return "Use letters, numbers, - or _ in property names.";
	}
	if (others.includes(k)) return `Another question already uses “${k}”.`;
	return null;
}

export function validKey(key: string): boolean {
	return keyProblem(key) === null;
}

const STOP = new Set(["a", "an", "the", "to", "my", "of", "in", "on", "for", "with", "at", "and", "or", "be", "do", "some", "something", "more", "today", "toward", "towards", "fully", "really", "every"]);

/** A short property name for a question: its last meaningful word, made unique. "read the Bible" → "bible". */
export function suggestKey(text: string, taken: string[] = []): string {
	const words = text.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").match(/[\p{L}\p{N}]+/gu) ?? [];
	const meaningful = words.filter((w) => !STOP.has(w));
	let base = meaningful[meaningful.length - 1] ?? words[words.length - 1] ?? "question";
	if (base.length < 3 && meaningful.length > 1) base = meaningful.slice(-2).join("-");
	let key = base;
	for (let n = 2; taken.includes(key); n++) key = `${base}-${n}`;
	return key;
}

/** Cleans what someone typed for a question: no "Did I do my best to", no "today?", no trailing punctuation. */
export function cleanText(text: string): string {
	return text
		.replace(/^\s*did i do my best to\s+/i, "")
		.replace(/\s+(today|yesterday)\s*\??\s*$/i, "")
		.replace(/[\s?.!]+$/, "")
		.trim();
}

/** The whole question for a day: "Did I do my best to set clear goals today?" */
export function sentence(text: string, when: string): string {
	return `Did I do my best to ${cleanText(text)} ${when}?`;
}

/** "set clear goals" → "Set clear goals" */
export function capitalize(text: string): string {
	const t = cleanText(text);
	return t.charAt(0).toUpperCase() + t.slice(1);
}
