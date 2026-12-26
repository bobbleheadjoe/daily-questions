import { ItemView, WorkspaceLeaf, debounce, setIcon } from "obsidian";
import type DailyQuestionsPlugin from "../main";
import { drawChart } from "./chart";
import { capitalize } from "./questions";
import { RANGES, RangeId, buildSeries, daysBetween, fmt, fmtAvg, previousWindow, rangeWindow, streak, windowAverage } from "./scores";
import { AllScores, today } from "./store";
import { later } from "./later";

export const VIEW_TYPE = "daily-questions-review";
export const ICON = "gauge";

/** The review tab: one card per question, with its average and a chart for the chosen range. */
export class ReviewView extends ItemView {
	private data: AllScores | null = null;
	private charts: { host: HTMLElement; key: string }[] = [];
	private observer: ResizeObserver | null = null;
	private lastWidths = new WeakMap<HTMLElement, number>();
	private animateNext = true;

	constructor(leaf: WorkspaceLeaf, private plugin: DailyQuestionsPlugin) {
		super(leaf);
	}

	getViewType(): string {
		return VIEW_TYPE;
	}

	getDisplayText(): string {
		return "Daily Questions";
	}

	getIcon(): string {
		return ICON;
	}

	async onOpen(): Promise<void> {
		this.contentEl.addClass("dq-view");
		this.observer = new ResizeObserver((entries) => {
			for (const e of entries) {
				const host = e.target as HTMLElement;
				const w = Math.floor(e.contentRect.width);
				if (w > 0 && this.lastWidths.get(host) !== w) this.drawOne(host);
			}
		});
		const refresh = debounce(() => this.refresh(false), 400, true);
		this.registerEvent(
			this.app.metadataCache.on("changed", (file) => {
				if (this.isDaily(file.path)) refresh();
			}),
		);
		this.registerEvent(this.app.vault.on("delete", (f) => this.isDaily(f.path) && refresh()));
		this.registerEvent(this.app.vault.on("rename", (f, old) => (this.isDaily(f.path) || this.isDaily(old)) && refresh()));
		// Midnight: "today" moves on.
		let day = today();
		this.registerInterval(
			window.setInterval(() => {
				if (today() !== day) {
					day = today();
					this.refresh(false);
				}
			}, 60_000),
		);
		this.refresh(true);
	}

	async onClose(): Promise<void> {
		this.observer?.disconnect();
		this.observer = null;
	}

	private isDaily(path: string): boolean {
		return !!path && this.plugin.isDailyPath(path);
	}

	/** Reads the scores again and redraws. */
	refresh(animate: boolean): void {
		this.data = this.plugin.store.all(this.plugin.questions());
		this.animateNext = animate;
		this.render();
	}

	private range(): RangeId {
		return this.plugin.settings.range;
	}

	private render(): void {
		const scrollTop = this.contentEl.scrollTop;
		const root = this.contentEl;
		root.empty();
		this.observer?.disconnect();
		this.charts = [];
		const data = this.data ?? this.plugin.store.all(this.plugin.questions());
		const questions = this.plugin.questions();
		const now = today();
		const range = this.range();
		const span = RANGES.find((r) => r.id === range)?.span ?? range;

		const head = root.createDiv("dq-head");
		const titles = head.createDiv("dq-titles");
		titles.createEl("h1", { text: "Daily Questions", cls: "dq-title" });
		titles.createDiv({ cls: "dq-sub", text: "Did I do my best to…? Your effort, not the result, from 1 to 10." });
		const controls = head.createDiv("dq-controls");
		const seg = controls.createDiv({ cls: "dq-seg", attr: { role: "tablist", "aria-label": "Range" } });
		for (const r of RANGES) {
			const b = seg.createEl("button", { text: r.label, cls: "dq-seg-btn", attr: { role: "tab", "aria-selected": String(r.id === range) } });
			if (r.id === range) b.addClass("is-active");
			b.addEventListener("click", () => {
				later(async () => {
					if (this.plugin.settings.range === r.id) return;
					this.plugin.settings.range = r.id;
					await this.plugin.saveSettings();
					this.animateNext = true;
					this.render();
					this.contentEl.querySelector<HTMLElement>(`.dq-seg-btn.is-active`)?.focus();
				});
			});
		}
		const todayDone = questions.length > 0 && questions.every((q) => data.byKey.get(q.key)?.has(now));
		const ask = controls.createEl("button", { cls: "mod-cta dq-ask-btn" });
		setIcon(ask.createSpan("dq-btn-icon"), todayDone ? "pencil" : ICON);
		ask.createSpan({ text: todayDone ? "Edit today" : "Answer today" });
		ask.addEventListener("click", () => void this.plugin.ask());

		if (!questions.length) {
			const empty = root.createDiv("dq-empty-state");
			empty.createEl("p", { text: "You don't have any questions yet. Add some in Settings → Daily Questions." });
			return;
		}

		// The numbers across the top.
		const win = rangeWindow(range, now);
		const prev = previousWindow(range, now);
		const allNow: number[] = [];
		const allPrev: number[] = [];
		for (const q of questions) {
			const m = data.byKey.get(q.key);
			if (!m) continue;
			for (const [k, v] of m) {
				if (k >= win.start && k <= win.end) allNow.push(v);
				else if (k >= prev.start && k <= prev.end) allPrev.push(v);
			}
		}
		const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
		const avgNow = mean(allNow);
		const avgPrev = mean(allPrev);
		let answeredDays = 0;
		for (const d of data.answered) if (d >= win.start && d <= win.end) answeredDays++;
		const totalDays = daysBetween(win.start, win.end) + 1;
		const run = streak(data.answered, now);

		const stats = root.createDiv("dq-stats");
		const stat = (label: string, value: string, extra?: (el: HTMLElement) => void) => {
			const s = stats.createDiv("dq-stat");
			s.createDiv({ cls: "dq-stat-label", text: label });
			const v = s.createDiv("dq-stat-value");
			v.createSpan({ text: value });
			extra?.(v);
		};
		stat(`Average, past ${span}`, fmtAvg(avgNow), (v) => this.delta(v, avgNow, avgPrev, span));
		stat("Days answered", `${answeredDays}`, (v) => v.createSpan({ cls: "dq-stat-of", text: ` of ${totalDays}` }));
		stat("Streak", `${run}`, (v) => v.createSpan({ cls: "dq-stat-of", text: run === 1 ? " day" : " days" }));

		if (!data.answered.size) {
			const hint = root.createDiv("dq-hint-card");
			setIcon(hint.createDiv("dq-hint-icon"), "sparkles");
			const t = hint.createDiv("dq-hint-text");
			t.createDiv({ cls: "dq-hint-title", text: "No scores yet" });
			t.createDiv({ text: "Answer today's questions and your charts start here. Every score is saved in your daily note." });
		}

		const grid = root.createDiv("dq-grid");
		for (const q of questions) {
			const scores = data.byKey.get(q.key) ?? new Map<string, number>();
			const series = buildSeries(scores, range, now);
			const before = windowAverage(scores, prev.start, prev.end).average;
			const card = grid.createDiv("dq-card");
			const top = card.createDiv("dq-card-top");
			const name = top.createDiv("dq-card-name");
			name.createDiv({ cls: "dq-card-title", text: capitalize(q.text) });
			name.createDiv({ cls: "dq-card-key", text: q.key, attr: { "aria-label": `Saved as the “${q.key}” property` } });
			const big = top.createDiv("dq-card-avg");
			big.createSpan({ cls: "dq-card-num", text: fmtAvg(series.average) });
			const sub = big.createDiv("dq-card-avg-label");
			sub.createSpan({ text: "average" });
			this.delta(sub, series.average, before, span);
			const host = card.createDiv("dq-chart");
			this.charts.push({ host, key: q.key });
			card.createDiv({
				cls: "dq-card-foot",
				text: series.count ? `${series.count} of ${series.days} days answered` : `No scores in the past ${span}`,
			});
		}

		const credit = root.createDiv("dq-credit");
		credit.appendText("Daily Questions is a gift from ");
		credit.createEl("a", { text: "Practical PKM", href: "https://practicalpkm.com" });

		this.contentEl.scrollTop = scrollTop;
		for (const c of this.charts) {
			this.observer?.observe(c.host);
			this.drawOne(c.host);
		}
		this.animateNext = false;
	}

	private delta(parent: HTMLElement, now: number | null, before: number | null, span: string): void {
		if (now === null || before === null) return;
		const d = Math.round((now - before) * 10) / 10;
		const el = parent.createSpan({ cls: "dq-delta" });
		if (d === 0) {
			el.addClass("is-flat");
			el.setText("±0");
		} else {
			// Small moves are noise: only a change of 0.3 or more gets a color.
			el.addClass(Math.abs(d) < 0.3 ? "is-flat" : d > 0 ? "is-up" : "is-down");
			el.setText(`${d > 0 ? "▲" : "▼"} ${fmt(Math.abs(d))}`);
		}
		el.setAttr("aria-label", `${d > 0 ? "Up" : d < 0 ? "Down" : "No change"} from the ${span} before (${fmt(before)})`);
	}

	private drawOne(host: HTMLElement): void {
		const c = this.charts.find((x) => x.host === host);
		if (!c || !this.data) return;
		const w = Math.floor(host.clientWidth);
		if (!w) return;
		this.lastWidths.set(host, w);
		const series = buildSeries(this.data.byKey.get(c.key) ?? new Map<string, number>(), this.range(), today());
		drawChart(host, series, w, this.animateNext);
	}
}
