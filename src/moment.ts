import { moment as obsidianMoment } from "obsidian";

/**
 * The parts of Moment.js this plugin uses, typed here so the code doesn't depend on Moment's own
 * type package being installed. Obsidian ships Moment itself; only its types live elsewhere.
 */
export interface Moment {
	add(amount: number, unit: string): Moment;
	clone(): Moment;
	format(format?: string): string;
	get(unit: string): number;
	isValid(): boolean;
	set(values: Record<string, number>): Moment;
	subtract(amount: number, unit: string): Moment;
	year(): number;
}

export interface MomentFactory {
	(input?: string, format?: string, strict?: boolean): Moment;
}

export const moment = obsidianMoment as unknown as MomentFactory;
