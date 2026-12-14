import { Notice, Plugin, WorkspaceLeaf } from "obsidian";
import { AskModal } from "./src/ask";
import { dayOfPath } from "./src/dates";
import { Question, cleanText, defaultQuestions, validKey } from "./src/questions";
import { RANGES } from "./src/scores";
import { DEFAULT_SETTINGS, DQSettingTab, Settings } from "./src/settings";
import { Store } from "./src/store";
import { ICON, ReviewView, VIEW_TYPE } from "./src/view";

export default class DailyQuestionsPlugin extends Plugin {
	settings: Settings = { ...DEFAULT_SETTINGS };
	store!: Store;
	private ready!: Promise<void>;

	async onload(): Promise<void> {
		await this.loadSettings();
		this.store = new Store(this.app);

		this.registerView(VIEW_TYPE, (leaf: WorkspaceLeaf) => new ReviewView(leaf, this));
		this.addRibbonIcon(ICON, "Answer today's Daily Questions", () => void this.ask());
		this.addCommand({ id: "answer-today", name: "Answer today's Daily Questions", callback: () => void this.ask() });
		this.addCommand({ id: "open-review", name: "Open Daily Questions", callback: () => void this.openReview() });
		this.addSettingTab(new DQSettingTab(this.app, this));

		// Notes come and go: the store's list of daily notes has to be read again.
		const forget = () => this.store.forget();
		this.registerEvent(this.app.vault.on("create", forget));
		this.registerEvent(this.app.vault.on("delete", forget));
		this.registerEvent(this.app.vault.on("rename", forget));

		this.ready = new Promise((resolve) => {
			this.app.workspace.onLayoutReady(async () => {
				try {
					await this.firstRun();
				} catch (e) {
					console.error("Daily Questions", e);
				}
				resolve();
			});
		});
	}

	/** The first time it runs in a vault: LifeHQ's questions if the daily note template is LifeHQ's, Goldsmith's otherwise. */
	private async firstRun(): Promise<void> {
		if (this.settings.questions) return;
		const text = await this.store.templateText().catch(() => null);
		const { questions, source } = defaultQuestions(text);
		this.settings.questions = questions;
		this.settings.startedWith = source;
		await this.saveSettings();
		this.refreshViews();
	}

	/** The questions to ask: the ones in settings that have wording and a usable property name. */
	questions(): Question[] {
		const seen = new Set<string>();
		const out: Question[] = [];
		for (const q of this.settings.questions ?? []) {
			if (!cleanText(q.text) || !validKey(q.key) || seen.has(q.key)) continue;
			seen.add(q.key);
			out.push(q);
		}
		return out;
	}

	isDailyPath(path: string): boolean {
		return dayOfPath(path, this.store.config()) !== null;
	}

	async ask(day?: string): Promise<void> {
		await this.ready;
		if (!this.questions().length) {
			new Notice("Daily Questions: add a question in Settings → Daily Questions first.");
			return;
		}
		new AskModal(this.app, this, day).open();
	}

	async openReview(): Promise<void> {
		await this.ready;
		const existing = this.app.workspace.getLeavesOfType(VIEW_TYPE)[0];
		if (existing) {
			await this.app.workspace.revealLeaf(existing);
			(existing.view as ReviewView).refresh(false);
			return;
		}
		const leaf = this.app.workspace.getLeaf("tab");
		await leaf.setViewState({ type: VIEW_TYPE, active: true });
		await this.app.workspace.revealLeaf(leaf);
	}

	refreshViews(): void {
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE)) {
			if (leaf.view instanceof ReviewView) leaf.view.refresh(false);
		}
	}

	async loadSettings(): Promise<void> {
		const saved = ((await this.loadData()) ?? {}) as Partial<Settings>;
		this.settings = { ...DEFAULT_SETTINGS, ...saved };
		if (!RANGES.some((r) => r.id === this.settings.range)) this.settings.range = DEFAULT_SETTINGS.range;
		if (this.settings.questions && !Array.isArray(this.settings.questions)) this.settings.questions = null;
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}
}
