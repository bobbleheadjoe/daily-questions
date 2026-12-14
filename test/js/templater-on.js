// Turns on Templater's "Trigger Templater on new file creation" (kept in the vault's local storage in Templater 2.x) and reloads it.
const k = 'templater-local-settings';
app.saveLocalStorage(k, { ...(app.loadLocalStorage(k) ?? {}), trigger_on_file_creation: true });
await app.plugins.disablePlugin('templater-obsidian'); await app.plugins.enablePlugin('templater-obsidian');
await new Promise((r) => setTimeout(r, 500));
return { local: app.loadLocalStorage(k), tp: !!app.plugins.plugins['templater-obsidian'], onCreate: app.plugins.plugins['daily-questions'].store.templaterOnCreate() };
