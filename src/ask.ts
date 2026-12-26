import { App, Modal, Notice, TFile, setIcon } from "obsidian";
import { moment } from "./moment";
import type DailyQuestionsPlugin from "../main";
import { Question, capitalize, cleanText } from "./questions";
import { addDays, daysBetween, fmt } from "./scores";
import { Store, today } from "./store";
import { ReviewView } from "./view";

type Screen = "question" | "done";

/** How a day reads in a question: "today", "yesterday", "on Tuesday", "on Dec 2". */
export function whenWord(day: string, now: string): string {
	if (day === now) return "today";
	const ago = daysBetween(day, now);
	if (ago === 1) return "yesterday";
	const d = moment(day, "YYYY-MM-DD");
	return ago > 1 && ago < 7 ? `on ${d.format("dddd")}` : `on ${d.format("MMM D")}`;
}

/** Asks the Daily Questions one at a time and saves each score as soon as it's picked. */
export class AskModal extends Modal {
	private store: Store;
	private questions: Question[];
	private day: string;
	private index = 0;
	private screen: Screen = "question";
	/** The scores for the day on screen: what the note had, plus what's been picked since. */
	private answers: Record<string, number> = {};
	/** What this session has saved, by day, and where. */
	private written = new Map<string, Record<string, number>>();
	private where = new Map<string, { path: string; created: boolean }>();
	private failed = false;
	private pending: number | null = null;

	private dayLabel!: HTMLElement;
	private daySub!: HTMLElement;
	private prevDay!: HTMLButtonElement;
	private nextDay!: HTMLButtonElement;
	private countEl!: HTMLElement;
	private dotsEl!: HTMLElement;
	private stage!: HTMLElement;
	private scaleEl!: HTMLElement;
	private nums: HTMLButtonElement[] = [];
	private backBtn!: HTMLButtonElement;
	private skipBtn!: HTMLButtonElement;
	private hintEl!: HTMLElement;
	private doneEnd!: HTMLElement;

	constructor(app: App, private plugin: DailyQuestionsPlugin, day?: string) {
		super(app);
		this.store = plugin.store;
		this.questions = plugin.questions();
		this.day = day ?? today();
	}

	onOpen(): void {
		this.modalEl.addClass("dq-modal");
		// Lots of questions: a wider window, so the closing summary still fits without scrolling.
		this.modalEl.toggleClass("dq-many", this.questions.length > 8);
		const c = this.contentEl;
		c.addClass("dq-ask");

		const top = c.createDiv("dq-top");
		const sw = top.createDiv("dq-day");
		this.prevDay = sw.createEl("button", { cls: "dq-day-btn clickable-icon", attr: { "aria-label": "Previous day" } });
		setIcon(this.prevDay, "chevron-left");
		const label = sw.createDiv("dq-day-label");
		this.dayLabel = label.createSpan("dq-day-main");
		this.daySub = label.createSpan("dq-day-sub");
		this.nextDay = sw.createEl("button", { cls: "dq-day-btn clickable-icon", attr: { "aria-label": "Next day" } });
		setIcon(this.nextDay, "chevron-right");
		this.prevDay.addEventListener("click", () => this.changeDay(-1));
		this.nextDay.addEventListener("click", () => this.changeDay(1));
		this.countEl = top.createDiv("dq-count");

		this.dotsEl = c.createDiv("dq-dots");
		// Where the focus rests between questions. It has to be inside the content: Obsidian moves focus that lands
		// anywhere else in a dialog (even on the dialog itself) to its first button, which here is "Previous day".
		this.stage = c.createDiv({ cls: "dq-stage", attr: { tabindex: "-1" } });

		this.scaleEl = c.createDiv("dq-scale-wrap");
		const scale = this.scaleEl.createDiv({ cls: "dq-scale", attr: { role: "group", "aria-label": "Score from 1 to 10" } });
		for (let n = 1; n <= 10; n++) {
			const b = scale.createEl("button", { cls: "dq-num", text: String(n), attr: { "aria-label": `${n} out of 10` } });
			b.addEventListener("click", () => {
				this.pick(n);
				// Take the focus off the button (clicked or pressed with Space), so Enter or Space can't score the next question too.
				this.rest();
			});
			this.nums.push(b);
		}
		const ends = this.scaleEl.createDiv("dq-ends");
		ends.createSpan({ text: "Didn't try" });
		ends.createSpan({ text: "My very best" });

		const foot = c.createDiv("dq-foot");
		this.backBtn = foot.createEl("button", { text: "Back", cls: "dq-back" });
		this.backBtn.addEventListener("click", () => this.back());
		this.hintEl = foot.createDiv({ cls: "dq-hint" });
		this.skipBtn = foot.createEl("button", { text: "Skip", cls: "dq-skip" });
		this.skipBtn.addEventListener("click", () => this.next());
		this.doneEnd = foot.createDiv("dq-foot-end");
		const close = this.doneEnd.createEl("button", { text: "Done" });
		close.addEventListener("click", () => this.close());
		const charts = this.doneEnd.createEl("button", { cls: "mod-cta dq-charts-btn" });
		setIcon(charts.createSpan("dq-btn-icon"), "bar-chart-3");
		charts.createSpan({ text: "See your charts" });
		charts.addEventListener("click", () => {
			this.close();
			void this.plugin.openReview();
		});

		for (let i = 0; i <= 9; i++) {
			this.scope.register(null, String(i), (e) => {
				if (e.metaKey || e.ctrlKey || e.altKey) return true;
				this.pick(i === 0 ? 10 : i);
				return false;
			});
		}
		// Tab and Shift+Tab go round this dialog's own buttons. Obsidian only pulls focus back after it has left a
		// dialog, which can let it wander to the tabs behind this one.
		this.scope.register([], "Tab", () => (this.cycle(1), false));
		this.scope.register(["Shift"], "Tab", () => (this.cycle(-1), false));
		this.scope.register([], "ArrowRight", () => (this.next(), false));
		this.scope.register([], "ArrowLeft", () => (this.back(), false));
		this.scope.register([], "Enter", () => {
			const a = activeDocument.activeElement;
			// An HTML button or link (their tag names are upper case, whichever window they're in).
			if (a && (a.tagName === "BUTTON" || a.tagName === "A")) return true;
			if (this.screen === "question") this.next();
			return false;
		});

		this.loadDay();
		this.index = this.firstOpen();
		this.showQuestion(0);
		window.setTimeout(() => this.rest(), 0);
	}

	private cycle(dir: number): void {
		const all = Array.from(this.modalEl.querySelectorAll<HTMLElement>("button, a[href], [tabindex]:not([tabindex='-1'])")).filter(
			(el) => el.getAttribute("tabindex") !== "-1" && !(el as HTMLButtonElement).disabled && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden",
		);
		if (!all.length) return;
		const at = all.indexOf(activeDocument.activeElement as HTMLElement);
		const next = at < 0 ? (dir > 0 ? 0 : all.length - 1) : (at + dir + all.length) % all.length;
		all[next].focus();
	}

	/** Puts the focus on the question itself, where Enter moves on and the number keys score it. */
	private rest(): void {
		this.stage.focus({ preventScroll: true });
	}

	onClose(): void {
		if (this.pending !== null) {
			window.clearTimeout(this.pending);
			this.pending = null;
		}
		for (const [day, scores] of this.written) void this.store.verify(day, scores).catch((e) => console.error("Daily Questions", e));
		if (this.screen !== "done" && !this.failed) {
			const n = [...this.written.values()].reduce((s, r) => s + Object.keys(r).length, 0);
			if (n) {
				const paths = [...new Set([...this.written.keys()].map((d) => this.where.get(d)?.path ?? this.store.pathFor(d)))];
				new Notice(`Daily Questions: saved ${n} score${n === 1 ? "" : "s"} to ${paths.map((p) => p.replace(/\.md$/, "")).join(", ")}`);
			}
		}
		this.contentEl.empty();
	}

	private loadDay(): void {
		this.answers = { ...this.store.scoresFor(this.day, this.questions), ...(this.written.get(this.day) ?? {}) };
		const now = today();
		const d = moment(this.day, "YYYY-MM-DD");
		const ago = daysBetween(this.day, now);
		if (ago === 0) {
			this.dayLabel.setText("Today");
			this.daySub.setText(d.format("ddd, MMM D"));
		} else if (ago === 1) {
			this.dayLabel.setText("Yesterday");
			this.daySub.setText(d.format("ddd, MMM D"));
		} else {
			this.dayLabel.setText(d.format("ddd, MMM D"));
			this.daySub.setText(d.year() === moment().year() ? `${ago} days ago` : d.format("YYYY"));
		}
		this.nextDay.disabled = this.day >= now;
		this.nextDay.toggleClass("is-disabled", this.day >= now);
	}

	/** The first question the day hasn't answered, or the first question. */
	private firstOpen(): number {
		const i = this.questions.findIndex((q) => this.answers[q.key] === undefined);
		return i < 0 ? 0 : i;
	}

	private changeDay(delta: number): void {
		const next = addDays(this.day, delta);
		if (next > today()) return;
		if (this.pending !== null) {
			window.clearTimeout(this.pending);
			this.pending = null;
		}
		this.day = next;
		this.loadDay();
		this.index = this.firstOpen();
		this.showQuestion(delta < 0 ? -1 : 1, true);
	}

	private renderDots(): void {
		this.dotsEl.empty();
		this.questions.forEach((q, i) => {
			const v = this.answers[q.key];
			const d = this.dotsEl.createEl("button", {
				cls: "dq-dot",
				attr: { tabindex: "-1", "aria-label": `${capitalize(q.text)}: ${v === undefined ? "not answered" : fmt(v)}` },
			});
			if (v !== undefined) d.addClass("is-answered");
			if (this.screen === "question" && i === this.index) d.addClass("is-current");
			d.addEventListener("click", () => this.jump(i));
		});
	}

	private jump(i: number): void {
		if (this.pending !== null) {
			window.clearTimeout(this.pending);
			this.pending = null;
		}
		const dir = i === this.index && this.screen === "question" ? 0 : i > this.index ? 1 : -1;
		this.index = i;
		this.showQuestion(this.screen === "done" ? -1 : dir);
	}

	private showQuestion(dir: number, dayChanged = false): void {
		this.screen = "question";
		this.contentEl.removeClass("is-done");
		const q = this.questions[this.index];
		this.countEl.setText(`${this.index + 1} of ${this.questions.length}`);
		this.renderDots();
		this.stage.empty();
		const card = this.stage.createDiv("dq-q");
		if (dir) card.addClass(dir > 0 ? "dq-from-right" : "dq-from-left");
		if (dayChanged) card.addClass("dq-day-changed");
		const h = card.createEl("h2", { cls: "dq-sentence" });
		h.appendText("Did I do my best to ");
		h.createSpan({ cls: "dq-em", text: cleanText(q.text) });
		h.appendText(` ${whenWord(this.day, today())}?`);
		const v = this.answers[q.key];
		this.nums.forEach((b, i) => {
			const on = v !== undefined && Math.round(v) === i + 1;
			b.toggleClass("is-selected", on);
			b.removeClass("is-picked");
			b.setAttr("aria-pressed", String(on));
		});
		this.backBtn.disabled = this.index === 0;
		this.skipBtn.setText(v === undefined ? "Skip" : this.index === this.questions.length - 1 ? "Finish" : "Next");
		this.skipBtn.toggleClass("mod-cta", v !== undefined);
		this.skipBtn.toggleClass("is-gone", false);
		this.doneEnd.toggleClass("is-gone", true);
		this.hintEl.setText("Press 1–9, or 0 for 10");
	}

	private pick(n: number): void {
		if (this.screen !== "question") return;
		if (this.pending !== null) {
			// A key pressed while the last pick is still showing: finish that move first.
			window.clearTimeout(this.pending);
			this.pending = null;
			this.next();
			if (this.screen !== "question") return;
		}
		const q = this.questions[this.index];
		this.answers[q.key] = n;
		const mine = this.written.get(this.day) ?? {};
		mine[q.key] = n;
		this.written.set(this.day, mine);
		this.nums.forEach((b, i) => {
			b.toggleClass("is-selected", i + 1 === n);
			b.toggleClass("is-picked", i + 1 === n);
			b.setAttr("aria-pressed", String(i + 1 === n));
		});
		this.renderDots();
		this.save(this.day, q.key, n);
		this.pending = window.setTimeout(() => {
			this.pending = null;
			this.next();
		}, 230);
	}

	private save(day: string, key: string, n: number): void {
		this.store
			.write(day, key, n)
			.then((res) => {
				if (res) this.where.set(day, { path: res.file.path, created: (this.where.get(day)?.created ?? false) || res.created });
			})
			.catch((e: Error) => {
				console.error("Daily Questions", e);
				if (!this.failed) new Notice(`Daily Questions couldn't save your score: ${e.message}`);
				this.failed = true;
			});
	}

	private next(): void {
		if (this.screen !== "question") return;
		if (this.pending !== null) {
			window.clearTimeout(this.pending);
			this.pending = null;
		}
		if (this.index < this.questions.length - 1) {
			this.index++;
			this.showQuestion(1);
		} else {
			void this.showDone();
		}
	}

	private back(): void {
		if (this.pending !== null) {
			window.clearTimeout(this.pending);
			this.pending = null;
		}
		if (this.screen === "done") {
			this.index = this.questions.length - 1;
			this.showQuestion(-1);
		} else if (this.index > 0) {
			this.index--;
			this.showQuestion(-1);
		}
	}

	private async showDone(): Promise<void> {
		this.screen = "done";
		this.contentEl.addClass("is-done");
		this.countEl.setText("");
		this.renderDots();
		this.backBtn.disabled = false;
		this.skipBtn.addClass("is-gone");
		this.doneEnd.removeClass("is-gone");
		this.hintEl.setText("");
		this.stage.empty();
		const day = this.day;
		const answered = this.questions.filter((q) => this.answers[q.key] !== undefined);
		const done = this.stage.createDiv("dq-done dq-from-right");

		const head = done.createDiv("dq-done-head");
		const badge = head.createDiv("dq-badge");
		setIcon(badge, answered.length ? "check" : "circle-dashed");
		if (!answered.length) badge.addClass("is-empty");
		const when = whenWord(day, today());
		const title = head.createEl("h2", { cls: "dq-done-title" });
		if (!answered.length) title.setText("Nothing saved");
		else if (answered.length === this.questions.length) title.setText(when === "today" ? "All done for today" : when === "yesterday" ? "All done for yesterday" : `All done for ${moment(day, "YYYY-MM-DD").format("ddd, MMM D")}`);
		else title.setText(`${answered.length} of ${this.questions.length} answered`);

		const line = done.createDiv("dq-done-where");
		if (!answered.length) {
			line.setText("You skipped every question, so no note was changed.");
		} else {
			line.createSpan({ text: "Saving…" });
			await this.store.idle();
			if (this.screen !== "done" || this.day !== day || !line.isConnected) return;
			line.empty();
			const info = this.where.get(day);
			const path = info?.path ?? this.store.pathFor(day);
			line.appendText(info?.created ? "Saved to a new daily note, " : this.written.get(day) ? "Saved to " : "Your scores are in ");
			const a = line.createEl("a", { cls: "internal-link dq-note-link", text: path.replace(/\.md$/, ""), href: "#" });
			a.addEventListener("click", (e) => {
				e.preventDefault();
				this.openNote(path);
			});
		}

		if (answered.length) {
			const list = done.createDiv("dq-summary");
			if (this.questions.length > 18) list.addClass("is-long");
			for (const q of this.questions) {
				const v = this.answers[q.key];
				const row = list.createDiv("dq-sum-row");
				row.createSpan({ cls: "dq-sum-text", text: capitalize(q.text) });
				const s = row.createSpan({ cls: "dq-sum-score", text: v === undefined ? "–" : fmt(v) });
				if (v === undefined) s.addClass("is-skipped");
			}
		}

		const yesterday = addDays(today(), -1);
		if (day === today() && answered.length && !Object.keys(this.store.scoresFor(yesterday, this.questions)).length && !this.written.has(yesterday)) {
			const more = done.createDiv("dq-more");
			const a = more.createEl("a", { text: "Missed yesterday? Answer it too", href: "#" });
			a.addEventListener("click", (e) => {
				e.preventDefault();
				this.changeDay(-1);
			});
		}
		this.doneEnd.querySelector<HTMLButtonElement>(".dq-charts-btn")?.focus();
	}

	private openNote(path: string): void {
		const f = this.app.vault.getAbstractFileByPath(path);
		this.close();
		if (!(f instanceof TFile)) return;
		const inReview = this.app.workspace.getActiveViewOfType(ReviewView);
		void this.app.workspace.getLeaf(inReview ? "tab" : false).openFile(f);
	}
}
