// Just enough of the "obsidian" module for the unit tests to load the plugin's plain functions.
import moment from "moment";
export { moment };
export class TFile {}
export class TFolder {}
export class Plugin {}
export class PluginSettingTab {}
export class Setting {}
export class Modal {}
export class ItemView {}
export class Notice {}
export class App {}
export class WorkspaceLeaf {}
export const setIcon = () => {};
export const debounce = (fn) => fn;
export const normalizePath = (p) => p.replace(/\/+/g, "/").replace(/^\/|\/$/g, "");
