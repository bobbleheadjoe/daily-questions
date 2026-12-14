// Shows the plugin's settings tab inside the main window (never Obsidian's Settings window, which takes keyboard focus in 1.15),
// in a frame built like Obsidian's own settings, and keeps it in window.__settingsHost for checks.
for (const b of document.querySelectorAll('.dq-modal .modal-header-button')) b.click(); document.querySelectorAll('.dq-test-settings').forEach((m) => m.remove()); await new Promise((r) => setTimeout(r, 250));
const tab = app.setting.pluginTabs.find((t) => t.id === 'daily-questions');
const wrap = document.body.createDiv({ cls: 'modal-container mod-dim dq-test-settings' });
wrap.createDiv('modal-bg');
const modal = wrap.createDiv({ cls: 'modal mod-settings mod-sidebar-layout' });
const content = modal.createDiv({ cls: 'modal-content vertical-tabs-container' });
const header = content.createDiv({ cls: 'vertical-tab-header' });
for (const [group, items] of [['Options', ['General', 'Editor', 'Files and links', 'Appearance', 'Hotkeys']], ['Community plugins', ['Daily Questions']]]) {
  const g = header.createDiv('vertical-tab-header-group');
  g.createDiv({ cls: 'vertical-tab-header-group-title', text: group });
  const list = g.createDiv('vertical-tab-header-group-items');
  for (const i of items) list.createDiv({ cls: 'vertical-tab-nav-item' + (i === 'Daily Questions' ? ' is-active' : ''), text: i });
}
const cc = content.createDiv({ cls: 'vertical-tab-content-container' });
const host = cc.createDiv({ cls: 'vertical-tab-content' });
tab.containerEl = host;
tab.display();
window.__settingsHost = host;
cc.scrollTop = window.__settingsScroll ?? 0;
await new Promise((r) => setTimeout(r, 300));
return { rows: host.querySelectorAll('.dq-qrow').length, keys: [...host.querySelectorAll('.dq-qrow-key')].map((i) => i.value) };
