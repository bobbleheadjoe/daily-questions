/**
 * Reading scores and summing them up over a week, month, quarter or year.
 * Pure functions on "YYYY-MM-DD" day keys in local time, unit-tested in test/unit.test.mjs.
 */

/** A score from a property value: a number, or text like "8" or "8/10". Anything else (or outside 0–10) is null. */
export function toScore(v: unknown): number | null {
	if (Array.isArray(v)) return v.length === 1 ? toScore(v[0]) : null;
	if (typeof v === "number") return Number.isFinite(v) && v >= 0 && v <= 10 ? v : null;
	if (typeof v !== "string") return null;
	const m = /^\s*(\d{1,2}(?:[.,]\d+)?)\s*(?:\/\s*10)?\s*$/.exec(v);
	if (!m) return null;
	const n = parseFloat(m[1].replace(",", "."));
	return n >= 0 && n <= 10 ? n : null;
}

export function dayKey(d: Date): string {
	const m = d.getMonth() + 1;
	const day = d.getDate();
	return `${d.getFullYear()}-${m < 10 ? "0" : ""}${m}-${day < 10 ? "0" : ""}${day}`;
}

export function fromKey(key: string): Date {
	const [y, m, d] = key.split("-").map(Number);
	return new Date(y, m - 1, d);
}

export function addDays(key: string, n: number): string {
	const d = fromKey(key);
	d.setDate(d.getDate() + n);
	return dayKey(d);
}

/** Whole days from a to b (b later is positive). */
export function daysBetween(a: string, b: string): number {
	return Math.round((fromKey(b).getTime() - fromKey(a).getTime()) / 86_400_000);
}

export type RangeId = "week" | "month" | "quarter" | "year";

/** `span` finishes "in the past …" and "the … before". */
export const RANGES: { id: RangeId; label: string; span: string }[] = [
	{ id: "week", label: "Week", span: "7 days" },
	{ id: "month", label: "Month", span: "30 days" },
	{ id: "quarter", label: "Quarter", span: "13 weeks" },
	{ id: "year", label: "Year", span: "12 months" },
];

export interface Bucket {
	/** First and last day the bar covers. */
	start: string;
	end: string;
	/** Average score of the days in it that have one, or null if none do. */
	value: number | null;
	/** How many days in it have a score. */
	count: number;
}

export interface Series {
	range: RangeId;
	unit: "day" | "week" | "month";
	start: string;
	end: string;
	buckets: Bucket[];
	average: number | null;
	/** Days with a score. */
	count: number;
	/** Days in the window. */
	days: number;
}

/** The days a range covers, ending today: the past 7 days, 30 days, 13 weeks, or 12 calendar months. */
export function rangeWindow(range: RangeId, today: string): { start: string; end: string; unit: Series["unit"] } {
	switch (range) {
		case "week":
			return { start: addDays(today, -6), end: today, unit: "day" };
		case "month":
			return { start: addDays(today, -29), end: today, unit: "day" };
		case "quarter":
			return { start: addDays(today, -90), end: today, unit: "week" };
		case "year": {
			const d = fromKey(today);
			return { start: dayKey(new Date(d.getFullYear(), d.getMonth() - 11, 1)), end: today, unit: "month" };
		}
	}
}

export function windowAverage(scores: Map<string, number>, start: string, end: string): { average: number | null; count: number } {
	let sum = 0;
	let count = 0;
	for (const [k, v] of scores) {
		if (k >= start && k <= end) {
			sum += v;
			count++;
		}
	}
	return { average: count ? sum / count : null, count };
}

/** One question's scores over a range, cut into bars: days for a week or month, weeks for a quarter, months for a year. */
export function buildSeries(scores: Map<string, number>, range: RangeId, today: string): Series {
	const { start, end, unit } = rangeWindow(range, today);
	const buckets: Bucket[] = [];
	const push = (s: string, e: string) => {
		const { average, count } = windowAverage(scores, s, e);
		buckets.push({ start: s, end: e, value: average, count });
	};
	if (unit === "day") {
		for (let k = start; k <= end; k = addDays(k, 1)) push(k, k);
	} else if (unit === "week") {
		for (let k = start; k <= end; k = addDays(k, 7)) push(k, addDays(k, 6) < end ? addDays(k, 6) : end);
	} else {
		const d = fromKey(start);
		for (let i = 0; i < 12; i++) {
			const s = dayKey(new Date(d.getFullYear(), d.getMonth() + i, 1));
			const last = dayKey(new Date(d.getFullYear(), d.getMonth() + i + 1, 0));
			push(s, last < end ? last : end);
		}
	}
	const { average, count } = windowAverage(scores, start, end);
	return { range, unit, start, end, buckets, average, count, days: daysBetween(start, end) + 1 };
}

/** The window of the same length just before this one, to compare against. */
export function previousWindow(range: RangeId, today: string): { start: string; end: string } {
	const { start, end } = rangeWindow(range, today);
	const len = daysBetween(start, end) + 1;
	return { start: addDays(start, -len), end: addDays(start, -1) };
}

/** Days in a row with at least one answer, ending today, or yesterday if today isn't answered yet. */
export function streak(answered: Set<string>, today: string): number {
	let k = answered.has(today) ? today : addDays(today, -1);
	let n = 0;
	while (answered.has(k)) {
		n++;
		k = addDays(k, -1);
	}
	return n;
}

/** An average, always to one decimal: 7.25 → "7.3", 8 → "8.0", null → "–" */
export function fmtAvg(n: number | null): string {
	return n === null ? "–" : (Math.round(n * 10) / 10).toFixed(1);
}

/** A score: 7.25 → "7.3", 8 → "8", null → "–" */
export function fmt(n: number | null): string {
	if (n === null) return "–";
	const r = Math.round(n * 10) / 10;
	return Number.isInteger(r) ? String(r) : r.toFixed(1);
}
