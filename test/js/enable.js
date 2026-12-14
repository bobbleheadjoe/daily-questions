// Turns off restricted mode, waits for the plugin (and its first run), and clears the "trust this vault" dialog and its keymap scope.
for (let i = 0; i < 60 && !(window.app && app.workspace); i++) await new Promise((r) => setTimeout(r, 500));
await new Promise((r) => app.workspace.onLayoutReady(r));
if (!app.plugins.isEnabled()) await app.plugins.setEnable(true);
for (let i = 0; i < 60 && !app.plugins.plugins['daily-questions']; i++) await new Promise((r) => setTimeout(r, 500));
const p = app.plugins.plugins['daily-questions'];
for (let i = 0; i < 40 && !p?.settings?.questions; i++) await new Promise((r) => setTimeout(r, 250));
document.querySelectorAll('.modal-container').forEach((m) => m.remove());
let popped = 0;
for (let i = 0; i < 5; i++) {
  const st = app.keymap.getWindowStack ? app.keymap.getWindowStack(window) : null;
  const scope = st?.scope ?? app.keymap.scope;
  if (scope && scope !== app.scope && scope.tabFocusContainerEl && !scope.tabFocusContainerEl.isConnected) { app.keymap.popScope(scope); popped++; } else break;
}
const ribbon = document.querySelector('.side-dock-ribbon-action[aria-label="Answer today\'s Daily Questions"]');
return {
  vault: app.vault.getName(), version: window.require('electron').ipcRenderer.sendSync('version'),
  loaded: !!p, periodic: !!app.plugins.plugins['periodic-notes'], notes: app.vault.getMarkdownFiles().length,
  ribbon: !!ribbon, commands: ['daily-questions:answer-today', 'daily-questions:open-review'].map((c) => !!app.commands.findCommand(c)),
  config: p?.store.config(), startedWith: p?.settings.startedWith, questions: p?.settings.questions?.map((q) => q.key), popped,
};
