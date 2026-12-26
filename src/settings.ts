import { App, Notice, PluginSettingTab, debounce, setIcon } from "obsidian";
import type { Setting, SettingDefinitionItem } from "obsidian";
import type DailyQuestionsPlugin from "../main";
import { GOLDSMITH, Question, cleanText, cloneQuestions, keyProblem, questionsFromTemplate, suggestKey } from "./questions";
import { RangeId } from "./scores";
import { templateFile } from "./dates";
import { later } from "./later";

export interface Settings {
	/** Null until the first run has picked the starting questions. */
	questions: Question[] | null;
	range: RangeId;
	/** Which questions the first run picked, for the record. */
	startedWith?: "lifehq" | "goldsmith";
}

export const DEFAULT_SETTINGS: Settings = { questions: null, range: "month" };

export class DQSettingTab extends PluginSettingTab {
	/** Rows added in this visit whose property name still follows their wording. */
	private autoKey = new WeakSet<Question>();
	private saveSoon = debounce(() => void this.save(), 500, true);

	constructor(app: App, private plugin: DailyQuestionsPlugin) {
		super(app, plugin);
	}

	private get list(): Question[] {
		if (!this.plugin.settings.questions) this.plugin.settings.questions = cloneQuestions(GOLDSMITH);
		return this.plugin.settings.questions;
	}

	private async save(): Promise<void> {
		await this.plugin.saveSettings();
		this.plugin.refreshViews();
	}

	/** Swaps in a new list, with an Undo in the notice. */
	private async replace(next: Question[], message: string): Promise<void> {
		const before = cloneQuestions(this.list);
		this.plugin.settings.questions = next;
		await this.save();
		this.update();
		const frag = createFragment();
		frag.appendText(message + " ");
		const undo = frag.createEl("a", { text: "Undo", href: "#" });
		const n = new Notice(frag, 8000);
		undo.addEventListener("click", (e) => {
			e.preventDefault();
			later(async () => {
				this.plugin.settings.questions = before;
				await this.save();
				this.update();
				n.hide();
			});
		});
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			{
				type: "group",
				heading: "Your questions",
				items: [
					{
						// The intro, the list of questions and the Add button, built as they always were and placed in one row with no title.
						name: " ",
						id: "questions",
						searchable: false,
						render: (setting: Setting) => {
							const el = setting.infoEl;
							setting.settingEl.addClass("dq-settings");
							setting.controlEl.hide();

							const intro = el.createDiv("dq-set-intro");
							intro.createEl("p", {
								text: "Each day you rate your effort, not the result, from 1 to 10. Every score is saved in that day's daily note as a number property, under the name you give it here.",
							});

							const list = el.createDiv("dq-qlist");
							this.list.forEach((q, i) => this.row(list, q, i));
							if (!this.list.length) list.createDiv({ cls: "dq-qlist-empty", text: "No questions yet. Add one below." });

							const add = el.createDiv("dq-qadd");
							const addBtn = add.createEl("button", { cls: "mod-cta" });
							setIcon(addBtn.createSpan("dq-btn-icon"), "plus");
							addBtn.createSpan({ text: "Add a question" });
							addBtn.addEventListener("click", () => {
								later(async () => {
									const q: Question = { text: "", key: "" };
									this.autoKey.add(q);
									this.list.push(q);
									await this.save();
									this.update();
									const inputs = this.containerEl.querySelectorAll<HTMLInputElement>(".dq-qrow-text");
									inputs[inputs.length - 1]?.focus();
								});
							});

							// Obsidian only empties a row's controls before drawing it again, so take these out by hand.
							return () => {
								intro.remove();
								list.remove();
								add.remove();
							};
						},
					},
					{
						name: "Use the questions in my daily note template",
						desc: "Turns the properties your daily note template leaves empty into your questions, in the same order. You can reword them afterwards. Scores you've already saved stay where they are.",
						render: (setting: Setting) => {
							setting.addButton((b) =>
								b.setButtonText("Use my template").onClick(async () => {
									const cfg = this.plugin.store.config();
									const tf = templateFile(this.app, cfg);
									if (!tf) {
										new Notice(cfg.template ? `Daily Questions can't find your daily note template, “${cfg.template}”.` : "You don't have a daily note template set up yet. Choose one in the Daily notes (or Periodic Notes) settings first.");
										return;
									}
									const text = await this.app.vault.read(tf);
									const found = questionsFromTemplate(text, this.list, (k) => this.plugin.store.isScoreKey(k));
									if (!found.length) {
										new Notice(`Your daily note template (${tf.path.replace(/\.md$/, "")}) has no empty properties to ask about.`);
										return;
									}
									await this.replace(found, `Now asking the ${found.length} question${found.length === 1 ? "" : "s"} from ${tf.basename}.`);
								}),
							);
						},
					},
					{
						name: "Start over with Marshall Goldsmith's six",
						desc: "The questions from his book Triggers: set clear goals, make progress toward my goals, find meaning, be happy, build positive relationships, be fully engaged.",
						render: (setting: Setting) => {
							setting.addButton((b) => b.setButtonText("Use Goldsmith's six").onClick(() => this.replace(cloneQuestions(GOLDSMITH), "Now asking Goldsmith's six questions.")));
						},
					},
				],
			},
			{
				type: "group",
				heading: "Where scores are saved",
				items: [
					{
						// Three lines of plain facts, read from the daily notes settings when the row is drawn.
						name: " ",
						id: "where",
						searchable: false,
						render: (setting: Setting) => {
							setting.controlEl.hide();
							const cfg = this.plugin.store.config();
							const from = cfg.source === "periodic-notes" ? "Periodic Notes" : cfg.source === "daily-notes" ? "the Daily notes plugin" : "no daily notes plugin is on, so the vault's top folder";
							const where = setting.infoEl.createDiv("dq-where");
							const line = (label: string, value: string) => {
								const r = where.createDiv("dq-where-row");
								r.createSpan({ cls: "dq-where-label", text: label });
								r.createSpan({ cls: "dq-where-value", text: value });
							};
							line("Daily notes", `${cfg.folder ? cfg.folder + "/" : ""}${cfg.format}`);
							line("New notes use", cfg.template ? cfg.template.replace(/\.md$/, "") : "no template");
							line("Settings from", from);
							return () => where.remove();
						},
					},
				],
			},
		];
	}

	private row(list: HTMLElement, q: Question, i: number): void {
		const row = list.createDiv("dq-qrow");
		row.createDiv({ cls: "dq-qrow-num", text: String(i + 1) });
		const main = row.createDiv("dq-qrow-main");

		const sent = main.createDiv("dq-qrow-sentence");
		sent.createSpan({ cls: "dq-qrow-fixed", text: "Did I do my best to" });
		const text = sent.createEl("input", { cls: "dq-qrow-text", attr: { type: "text", placeholder: "e.g. read the Bible", "aria-label": `Question ${i + 1}` } });
		text.value = q.text;
		sent.createSpan({ cls: "dq-qrow-fixed", text: "today?" });

		const prop = main.createDiv("dq-qrow-prop");
		prop.createSpan({ cls: "dq-qrow-fixed", text: "Saved as" });
		const key = prop.createEl("input", { cls: "dq-qrow-key", attr: { type: "text", placeholder: "property", spellcheck: "false", "aria-label": `Property for question ${i + 1}` } });
		key.value = q.key;
		const err = prop.createSpan({ cls: "dq-qrow-err" });

		const others = () => this.list.filter((x) => x !== q).map((x) => x.key);
		const check = (value: string): boolean => {
			const problem = keyProblem(value, others());
			err.setText(problem ?? "");
			key.toggleClass("is-invalid", !!problem);
			return !problem;
		};
		if (q.key || q.text) check(q.key);

		text.addEventListener("input", () => {
			q.text = text.value;
			if (this.autoKey.has(q)) {
				key.value = text.value.trim() ? suggestKey(cleanText(text.value), others()) : "";
				if (check(key.value)) q.key = key.value;
			}
			this.saveSoon();
		});
		text.addEventListener("change", () => {
			const c = cleanText(text.value);
			if (c !== text.value) {
				text.value = c;
				q.text = c;
				void this.save();
			}
		});
		key.addEventListener("input", () => {
			this.autoKey.delete(q);
			if (check(key.value)) {
				q.key = key.value;
				this.saveSoon();
			}
		});

		const actions = row.createDiv("dq-qrow-actions");
		const btn = (icon: string, label: string, disabled: boolean, fn: () => void | Promise<void>) => {
			const b = actions.createEl("button", { cls: "clickable-icon dq-qrow-btn", attr: { "aria-label": label } });
			setIcon(b, icon);
			if (disabled) {
				b.disabled = true;
				b.addClass("is-disabled");
			}
			b.addEventListener("click", () => void fn());
		};
		const move = async (to: number) => {
			const l = this.list;
			l.splice(i, 1);
			l.splice(to, 0, q);
			await this.save();
			this.update();
			const target = this.containerEl.querySelectorAll<HTMLElement>(".dq-qrow")[to]?.querySelector<HTMLButtonElement>(`.dq-qrow-btn[aria-label="${to < i ? "Move up" : "Move down"}"]:not([disabled])`);
			target?.focus();
		};
		btn("arrow-up", "Move up", i === 0, () => void move(i - 1));
		btn("arrow-down", "Move down", i === this.list.length - 1, () => void move(i + 1));
		btn("trash-2", "Remove", false, async () => {
			const before = cloneQuestions(this.list);
			this.list.splice(i, 1);
			await this.save();
			this.update();
			const frag = createFragment();
			frag.appendText(`Removed “${cleanText(q.text) || "question"}”. Its scores stay in your notes. `);
			const undo = frag.createEl("a", { text: "Undo", href: "#" });
			const n = new Notice(frag, 8000);
			undo.addEventListener("click", (e) => {
				e.preventDefault();
				later(async () => {
					this.plugin.settings.questions = before;
					await this.save();
					this.update();
					n.hide();
				});
			});
		});
	}
}
