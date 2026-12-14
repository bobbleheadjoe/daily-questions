// Opens the review tab on the range in window.__range (default month), scrolled to the top, left sidebar open.
for (const b of document.querySelectorAll('.dq-modal .modal-header-button')) b.click(); document.querySelectorAll('.dq-test-settings').forEach((m) => m.remove()); await new Promise((r) => setTimeout(r, 250));
app.workspace.leftSplit.expand(); app.workspace.rightSplit.collapse();
const p = app.plugins.plugins['daily-questions'];
await p.openReview();
await new Promise((r) => setTimeout(r, 300));
const v = app.workspace.getLeavesOfType('daily-questions-review')[0].view;
const want = window.__range ?? 'month';
v.contentEl.querySelectorAll('.dq-seg-btn')[['week', 'month', 'quarter', 'year'].indexOf(want)].click();
await new Promise((r) => setTimeout(r, 700));
v.contentEl.scrollTop = window.__scroll ?? 0;
return { range: p.settings.range };
