import { moment } from "./moment";
import { Bucket, Series, fmt, fmtAvg } from "./scores";

const NS = "http://www.w3.org/2000/svg";

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, parent?: Element): SVGElementTagNameMap[K] {
	const e = activeDocument.createElementNS(NS, tag);
	for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
	parent?.appendChild(e);
	return e;
}

const day = (k: string) => moment(k, "YYYY-MM-DD");

/** What a bar's tooltip says. */
function describe(b: Bucket, unit: Series["unit"]): string {
	const score = b.value === null ? "no scores" : unit === "day" ? fmt(b.value) : `${fmtAvg(b.value)} average, ${b.count} day${b.count === 1 ? "" : "s"}`;
	if (unit === "day") return `${day(b.start).format("ddd, MMM D")}: ${score}`;
	if (unit === "week") return `${day(b.start).format("MMM D")} – ${day(b.end).format("MMM D")}: ${score}`;
	return `${day(b.start).format("MMMM YYYY")}: ${score}`;
}

/** The labels under the bars, picked so they never crowd each other. */
function xLabels(s: Series, slot: number): (string | null)[] {
	const n = s.buckets.length;
	return s.buckets.map((b, i) => {
		switch (s.range) {
			case "week":
				return day(b.start).format(slot >= 44 ? "ddd" : "dd");
			case "month":
				return (n - 1 - i) % 7 === 0 ? day(b.start).format("MMM D") : null;
			case "quarter":
				return i % 4 === 0 ? day(b.start).format("MMM D") : null;
			case "year": {
				const name = day(b.start).format("MMM");
				return slot >= 34 ? name : i % 2 === 0 ? name : null;
			}
		}
	});
}

/**
 * Draws one question's bars at the host's real width, so the text in it is exactly the theme's size.
 * Scores run 0–10 up the side; the dashed line is the average for the whole range.
 */
export function drawChart(host: HTMLElement, s: Series, width: number, animate: boolean): void {
	host.empty();
	const H = 150;
	const top = s.range === "week" ? 22 : 10;
	const bottom = 24;
	const left = 26;
	const right = 2;
	const w = Math.max(120, Math.floor(width));
	const plotW = w - left - right;
	const plotH = H - top - bottom;
	const y = (v: number) => top + plotH - (v / 10) * plotH;
	const svg = el("svg", { width: w, height: H, viewBox: `0 0 ${w} ${H}`, class: "dq-chart-svg", role: "img" });
	host.appendChild(svg);
	const avgText = s.average === null ? "no scores" : `average ${fmtAvg(s.average)}`;
	svg.setAttribute("aria-label", `Scores by ${s.unit}: ${avgText}`);

	for (const v of [0, 5, 10]) {
		el("line", { x1: left, x2: w - right, y1: y(v), y2: y(v), class: v === 0 ? "dq-base" : "dq-gridline" }, svg);
		if (v > 0) {
			const t = el("text", { x: left - 7, y: y(v), "text-anchor": "end", "dominant-baseline": "central", class: "dq-ylabel" }, svg);
			t.textContent = String(v);
		}
	}

	const n = s.buckets.length;
	const slot = plotW / n;
	const barW = Math.max(3, Math.min(30, slot * (n > 20 ? 0.66 : 0.58)));
	const r = Math.min(4, barW / 2);
	// A column-wide target behind each bar, so the tooltip is easy to find on thin bars.
	const hits = el("g", { class: "dq-hits" }, svg);
	const bars = el("g", { class: animate ? "dq-bars is-growing" : "dq-bars" }, svg);
	const labels = xLabels(s, slot);
	s.buckets.forEach((b, i) => {
		const cx = left + slot * (i + 0.5);
		const x0 = cx - barW / 2;
		if (b.value === null) {
			el("circle", { cx, cy: y(0), r: 2, class: "dq-empty" }, bars);
		} else {
			const yt = y(Math.max(b.value, 0.25));
			const yb = y(0);
			const d = `M${x0},${yb} L${x0},${yt + r} Q${x0},${yt} ${x0 + r},${yt} L${x0 + barW - r},${yt} Q${x0 + barW},${yt} ${x0 + barW},${yt + r} L${x0 + barW},${yb} Z`;
			const p = el("path", { d, class: "dq-bar" }, bars);
			p.style.setProperty("--dq-delay", `${Math.round((i / n) * 160)}ms`);
			el("title", {}, p).textContent = describe(b, s.unit);
			if (s.range === "week") {
				const t = el("text", { x: cx, y: yt - 6, "text-anchor": "middle", class: "dq-vlabel" }, svg);
				t.textContent = fmt(b.value);
			}
		}
		const hit = el("rect", { x: left + slot * i, y: top - 4, width: slot, height: plotH + 4, class: "dq-hit" }, hits);
		el("title", {}, hit).textContent = describe(b, s.unit);
		const label = labels[i];
		if (label) {
			let anchor = "middle";
			let lx = cx;
			// Keep edge labels inside the chart.
			if (s.range !== "week" && s.range !== "year") {
				if (i === 0) {
					anchor = "start";
					lx = x0;
				} else if (i === n - 1) {
					anchor = "end";
					lx = x0 + barW;
				}
			}
			const t = el("text", { x: lx, y: H - 6, "text-anchor": anchor, class: "dq-xlabel" }, svg);
			t.textContent = label;
		}
	});

	if (s.average !== null) {
		const line = el("line", { x1: left, x2: w - right, y1: y(s.average), y2: y(s.average), class: "dq-avg" }, svg);
		el("title", {}, line).textContent = avgText;
	}
}
