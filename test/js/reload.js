// Loads the plugin's files again after a rebuild (disable + enable re-reads main.js and styles.css).
for (const b of document.querySelectorAll('.dq-modal .modal-header-button')) b.click(); document.querySelectorAll('.dq-test-settings').forEach((m) => m.remove()); await new Promise((r) => setTimeout(r, 250));
await app.plugins.disablePlugin('daily-questions');
await app.plugins.enablePlugin('daily-questions');
const p = app.plugins.plugins['daily-questions'];
for (let i = 0; i < 40 && !p?.settings?.questions; i++) await new Promise((r) => setTimeout(r, 250));
return { loaded: !!p, questions: p?.questions().map((q) => q.key) };
