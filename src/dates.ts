import { App, TFile } from "obsidian";
import { moment } from "./moment";
import type { Moment } from "./moment";

export type { Moment };

export interface DailyConfig {
	folder: string;
	format: string;
	/** The template's path as the settings give it, often without ".md". Empty when there's none. */
	template: string;
	/** Which settings these came from. */
	source: "periodic-notes" | "daily-notes" | "default";
}

export const DEFAULT_FORMAT = "YYYY-MM-DD";

/** A period's settings in Periodic Notes. */
interface PeriodSettings {
	enabled?: boolean;
	folder?: unknown;
	format?: unknown;
	template?: unknown;
	templatePath?: unknown;
}

/** The core Daily notes plugin, as Obsidian keeps it. */
interface CoreDailyNotes {
	enabled?: boolean;
	instance?: { options?: { folder?: unknown; format?: unknown; template?: unknown } };
}

/** The parts of Obsidian outside its public API that hold the daily note settings. */
interface AppInternals {
	plugins?: {
		getPlugin?(id: string):
			| {
					settings?: {
						calendarSets?: unknown;
						activeCalendarSet?: string;
						daily?: PeriodSettings;
					};
			  }
			| null
			| undefined;
	};
	internalPlugins?: {
		getPluginById?(id: string): CoreDailyNotes | null | undefined;
		plugins?: Record<string, CoreDailyNotes | undefined>;
	};
}

function normFolder(folder: unknown): string {
	return typeof folder === "string" ? folder.trim().replace(/^\/+|\/+$/g, "") : "";
}

function str(v: unknown): string {
	return typeof v === "string" ? v.trim() : "";
}

/**
 * Reads the daily note folder, format and template from Periodic Notes or the core Daily notes plugin.
 * (From Year-End Review's getDailyConfig, extended with the template and Periodic Notes 1.0's calendar sets.)
 */
export function getDailyConfig(app: App): DailyConfig | null {
	const anyApp = app as App & AppInternals;
	const periodic = anyApp.plugins?.getPlugin?.("periodic-notes");
	const ps = periodic?.settings;
	if (periodic && ps) {
		// Periodic Notes 1.0 beta keeps its settings in "calendar sets".
		if (Array.isArray(ps.calendarSets)) {
			const sets = ps.calendarSets as ({ id?: string; day?: PeriodSettings } | null | undefined)[];
			const set = sets.find((s) => s?.id === ps.activeCalendarSet) ?? sets[0];
			const day = set?.day;
			if (day && day.enabled !== false) {
				return { folder: normFolder(day.folder), format: str(day.format) || DEFAULT_FORMAT, template: str(day.templatePath ?? day.template), source: "periodic-notes" };
			}
		}
		const pd = ps.daily;
		if (pd && pd.enabled !== false) {
			return { folder: normFolder(pd.folder), format: str(pd.format) || DEFAULT_FORMAT, template: str(pd.template), source: "periodic-notes" };
		}
	}
	const ip = anyApp.internalPlugins;
	const core = ip?.getPluginById?.("daily-notes") ?? ip?.plugins?.["daily-notes"];
	if (core?.enabled) {
		const o = core.instance?.options ?? {};
		return { folder: normFolder(o.folder), format: str(o.format) || DEFAULT_FORMAT, template: str(o.template), source: "daily-notes" };
	}
	return null;
}

/** The daily note settings, or the vault root and YYYY-MM-DD when no daily notes plugin is on. */
export function dailyConfig(app: App): DailyConfig {
	return getDailyConfig(app) ?? { folder: "", format: DEFAULT_FORMAT, template: "", source: "default" };
}

/** The template file the settings point at, which may be written without ".md". */
export function templateFile(app: App, cfg: DailyConfig): TFile | null {
	if (!cfg.template) return null;
	const path = cfg.template.replace(/^\/+/, "");
	const direct = app.vault.getAbstractFileByPath(path) ?? app.vault.getAbstractFileByPath(path + ".md");
	if (direct instanceof TFile) return direct;
	return app.metadataCache.getFirstLinkpathDest(path.replace(/\.md$/, ""), "") ?? null;
}

export function notePath(cfg: DailyConfig, date: Moment): string {
	const name = date.format(cfg.format || DEFAULT_FORMAT);
	return (cfg.folder ? `${cfg.folder}/${name}` : name).replace(/\/+/g, "/") + ".md";
}

/** The day ("YYYY-MM-DD") a note is the daily note for, or null. Matches how the daily notes plugins name them. */
export function dayOfPath(path: string, cfg: DailyConfig): string | null {
	if (!path.endsWith(".md") || !/\d/.test(path)) return null;
	const prefix = cfg.folder ? cfg.folder + "/" : "";
	if (prefix && !path.startsWith(prefix)) return null;
	const rel = path.slice(prefix.length, -3);
	const format = cfg.format || DEFAULT_FORMAT;
	let m = moment(rel, format, true);
	if (!m.isValid() && !format.includes("/")) {
		const base = rel.slice(rel.lastIndexOf("/") + 1);
		m = moment(base, format, true);
	}
	return m.isValid() ? m.format("YYYY-MM-DD") : null;
}

/**
 * Fills a daily note template the way the daily notes plugins do: {{date}}, {{time}}, {{title}},
 * {{date:FORMAT}}, {{time:FORMAT}}, {{date+1d:FORMAT}}, {{yesterday}} and {{tomorrow}}, any case.
 * Templater's <% %> tags are left for Templater.
 */
export function fillTemplate(content: string, date: Moment, format: string, now: Moment): string {
	const fmt = format || DEFAULT_FORMAT;
	const title = date.format(fmt);
	return content
		.replace(/{{\s*date\s*}}/gi, title)
		.replace(/{{\s*time\s*}}/gi, now.format("HH:mm"))
		.replace(/{{\s*title\s*}}/gi, title)
		.replace(/{{\s*(date|time)\s*(([+-]\d+)([yqmwdhs]))?\s*(:.+?)?}}/gi, (_all: string, _which: string, calc?: string, delta?: string, unit?: string, custom?: string) => {
			const d = date.clone().set({ hour: now.get("hour"), minute: now.get("minute"), second: now.get("second") });
			if (calc && delta && unit) d.add(parseInt(delta, 10), unit);
			return custom ? d.format(custom.substring(1).trim()) : d.format(fmt);
		})
		.replace(/{{\s*yesterday\s*}}/gi, date.clone().subtract(1, "day").format(fmt))
		.replace(/{{\s*tomorrow\s*}}/gi, date.clone().add(1, "day").format(fmt));
}
