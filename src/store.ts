import { App, Events, TFile, TFolder, normalizePath } from "obsidian";
import { moment } from "./moment";
import { DailyConfig, dailyConfig, dayOfPath, fillTemplate, notePath, templateFile } from "./dates";
import { Question } from "./questions";
import { dayKey, toScore } from "./scores";

/** Everything the review view needs: each question's scores by day, and the days with any answer. */
export interface AllScores {
	byKey: Map<string, Map<string, number>>;
	answered: Set<string>;
	notes: number;
}

/** The property in `fm` that matches `key`, exactly or else ignoring case (people type "Wife" for "wife"). */
export function matchKey(fm: Record<string, unknown> | undefined | null, key: string): string | null {
	if (!fm) return null;
	if (Object.prototype.hasOwnProperty.call(fm, key)) return key;
	const lower = key.toLowerCase();
	return Object.keys(fm).find((k) => k.toLowerCase() === lower) ?? null;
}

const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

/** Finds, creates and writes to daily notes. Writes go one at a time, in order. */
export class Store {
	private chain: Promise<unknown> = Promise.resolve();
	/** Notes this session created, and when, so a write can wait for Templater to finish with them. */
	private fresh = new Map<string, number>();

	constructor(private app: App) {}

	config(): DailyConfig {
		return dailyConfig(this.app);
	}

	private index: { sig: string; notes: Map<string, TFile> } | null = null;

	/** Drops the remembered list of daily notes (a note was made, deleted or renamed). */
	forget(): void {
		this.index = null;
	}

	/** Every daily note in the vault, by day. */
	dailyNotes(cfg = this.config()): Map<string, TFile> {
		const sig = `${cfg.folder}|${cfg.format}`;
		if (this.index?.sig === sig) return this.index.notes;
		const out = new Map<string, TFile>();
		for (const f of this.app.vault.getMarkdownFiles()) {
			const day = dayOfPath(f.path, cfg);
			if (!day) continue;
			// Two notes for one day: prefer the one where the settings would put it.
			if (!out.has(day) || f.path === notePath(cfg, moment(day, "YYYY-MM-DD"))) out.set(day, f);
		}
		this.index = { sig, notes: out };
		return out;
	}

	/** The daily note for a day, if there is one. */
	noteFor(day: string, cfg = this.config()): TFile | null {
		const f = this.app.vault.getAbstractFileByPath(normalizePath(notePath(cfg, moment(day, "YYYY-MM-DD"))));
		if (f instanceof TFile) return f;
		return this.dailyNotes(cfg).get(day) ?? null;
	}

	/** Where a day's note is, or would be created. */
	pathFor(day: string, cfg = this.config()): string {
		return this.noteFor(day, cfg)?.path ?? normalizePath(notePath(cfg, moment(day, "YYYY-MM-DD")));
	}

	/** The scores already saved for a day. */
	scoresFor(day: string, questions: Question[]): Record<string, number> {
		const f = this.noteFor(day);
		const fm = f ? this.app.metadataCache.getFileCache(f)?.frontmatter : null;
		const out: Record<string, number> = {};
		for (const q of questions) {
			const k = matchKey(fm, q.key);
			const s = k ? toScore(fm?.[k]) : null;
			if (s !== null) out[q.key] = s;
		}
		return out;
	}

	all(questions: Question[]): AllScores {
		const byKey = new Map<string, Map<string, number>>(questions.map((q) => [q.key, new Map()]));
		const answered = new Set<string>();
		const notes = this.dailyNotes();
		for (const [day, f] of notes) {
			const fm = this.app.metadataCache.getFileCache(f)?.frontmatter;
			if (!fm) continue;
			for (const q of questions) {
				const k = matchKey(fm, q.key);
				const s = k ? toScore(fm[k]) : null;
				if (s === null) continue;
				byKey.get(q.key)?.set(day, s);
				answered.add(day);
			}
		}
		return { byKey, answered, notes: notes.size };
	}

	/** For each key, whether every value it has in existing daily notes is a score (so it can be a question). */
	isScoreKey(key: string): boolean {
		for (const f of this.dailyNotes().values()) {
			const fm = this.app.metadataCache.getFileCache(f)?.frontmatter;
			const k = matchKey(fm, key);
			if (!k) continue;
			const v: unknown = fm?.[k];
			if (v === null || v === undefined || v === "") continue;
			if (toScore(v) === null) return false;
		}
		return true;
	}

	/** The template's text, or null when there's no template. */
	async templateText(cfg = this.config()): Promise<string | null> {
		const t = templateFile(this.app, cfg);
		return t ? this.app.vault.cachedRead(t) : null;
	}

	private async ensureFolder(path: string): Promise<void> {
		const dir = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
		if (!dir) return;
		const existing = this.app.vault.getAbstractFileByPath(dir);
		if (existing instanceof TFolder) return;
		let sofar = "";
		for (const part of dir.split("/")) {
			sofar = sofar ? `${sofar}/${part}` : part;
			if (!this.app.vault.getAbstractFileByPath(sofar)) {
				try {
					await this.app.vault.createFolder(sofar);
				} catch {
					// Made in the meantime by something else: fine.
				}
			}
		}
	}

	/** Templater runs on new notes a moment after they're made (when that's turned on); this waits for it. */
	private templaterOnCreate(): boolean {
		const anyApp = this.app as App & {
			plugins?: { getPlugin?(id: string): { settings?: { trigger_on_file_creation?: unknown } } | null | undefined };
		};
		const tp = anyApp.plugins?.getPlugin?.("templater-obsidian");
		if (!tp) return false;
		if (tp.settings?.trigger_on_file_creation) return true;
		try {
			// Templater 2.x keeps this switch in the vault's local storage.
			const local = anyApp.loadLocalStorage?.("templater-local-settings") as { trigger_on_file_creation?: unknown; on_file_creation?: unknown } | null;
			return !!(local?.trigger_on_file_creation ?? local?.on_file_creation);
		} catch {
			return false;
		}
	}

	private async settle(path: string): Promise<void> {
		const made = this.fresh.get(path);
		if (made === undefined) return;
		const left = made + 2500 - Date.now();
		if (left <= 0) return;
		await new Promise<void>((resolve) => {
			const ws = this.app.workspace;
			// Templater's own event, which the Workspace's typed events don't list.
			const ref = (ws as Events).on("templater:all-templates-executed", () => done());
			const timer = window.setTimeout(() => done(), left);
			const done = () => {
				window.clearTimeout(timer);
				ws.offref(ref);
				// Give Templater's own write a moment to land.
				window.setTimeout(resolve, 50);
			};
		});
		this.fresh.delete(path);
	}

	/** The day's daily note, made from the daily note template if it doesn't exist yet. */
	async ensureNote(day: string): Promise<{ file: TFile; created: boolean }> {
		const cfg = this.config();
		const existing = this.noteFor(day, cfg);
		if (existing) return { file: existing, created: false };
		const path = normalizePath(notePath(cfg, moment(day, "YYYY-MM-DD")));
		await this.ensureFolder(path);
		const raw = (await this.templateText(cfg)) ?? "";
		const content = fillTemplate(raw, moment(day, "YYYY-MM-DD"), cfg.format, moment());
		const file = await this.app.vault.create(path, content);
		this.forget();
		if (this.templaterOnCreate()) this.fresh.set(file.path, Date.now());
		return { file, created: true };
	}

	/** Saves one score (or removes it, for null), queued after any earlier writes. */
	write(day: string, key: string, value: number | null): Promise<{ file: TFile; created: boolean } | null> {
		const job = this.chain.then(async () => {
			if (value === null && !this.noteFor(day)) return null;
			const res = await this.ensureNote(day);
			await this.settle(res.file.path);
			await this.app.fileManager.processFrontMatter(res.file, (fm: Record<string, unknown>) => {
				const k = matchKey(fm, key) ?? key;
				if (value === null) delete fm[k];
				else fm[k] = value;
			});
			return res;
		});
		this.chain = job.catch(() => undefined);
		return job;
	}

	/** Resolves once every queued write is done. */
	async idle(): Promise<void> {
		await this.chain;
	}

	/**
	 * Makes sure a day's note holds the given scores, in case something rewrote the note just after it was made
	 * (a Templater template that takes its time, say). Writes only if a score is missing or different.
	 */
	async verify(day: string, scores: Record<string, number>): Promise<void> {
		await this.idle();
		const f = this.noteFor(day);
		if (!f || !Object.keys(scores).length) return;
		await sleep(150);
		const text = await this.app.vault.read(f);
		const off = Object.entries(scores).some(([k, v]) => !new RegExp(`^${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*:\\s*["']?${v}["']?\\s*$`, "mi").test(text));
		if (!off) return;
		await this.app.fileManager.processFrontMatter(f, (fm: Record<string, unknown>) => {
			for (const [key, v] of Object.entries(scores)) fm[matchKey(fm, key) ?? key] = v;
		});
	}
}

export function today(): string {
	return dayKey(new Date());
}
