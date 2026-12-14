// Shows every screen of the questions at 1204 x 642 (Mike's screencast window) in three sidebar layouts, plus the review tab,
// and lists anything that scrolls, spills, overlaps, sits off screen, or uses text under the theme's small UI size.
// Also tries a long question and a 12-question list (in memory only; settings aren't saved).
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const win = window.require('@electron/remote').getCurrentWindow();
win.setSize(1204, 642);
await sleep(500);
const p = app.plugins.plugins['daily-questions'];
const minFont = parseFloat(getComputedStyle(document.body).getPropertyValue('--font-ui-small')) || 13;
const real = p.settings.questions;

function smallText(root) {
  const out = [];
  for (const el of root.querySelectorAll('*')) {
    if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
    const r = el.getBoundingClientRect();
    if (!r.width) continue;
    const fs = parseFloat(getComputedStyle(el).fontSize);
    if (fs < minFont - 0.01) out.push(`${el.className?.baseVal ?? el.className}:${fs}`);
  }
  return [...new Set(out)];
}
function measureModal(name) {
  const m = [...document.querySelectorAll('.dq-modal')].pop();
  const r = m.getBoundingClientRect();
  const c = m.querySelector('.modal-content');
  const spill = [...m.querySelectorAll('*')].filter((el) => {
    const b = el.getBoundingClientRect();
    return b.width && b.height && (b.bottom > r.bottom + 0.5 || b.right > r.right + 0.5 || b.left < r.left - 0.5 || b.top < r.top - 0.5);
  }).map((el) => el.className?.baseVal ?? el.className).slice(0, 3);
  // Text that wraps inside a button, or a sentence cut off.
  const clipped = [...m.querySelectorAll('button, .dq-sum-text, .dq-day-label, .dq-sentence')].filter((el) => el.scrollWidth > el.clientWidth + 1 && !el.classList.contains('dq-sum-text')).map((el) => el.className);
  const foot = m.querySelector('.dq-foot').getBoundingClientRect();
  const overFoot = [...m.querySelectorAll('.dq-stage *, .dq-scale-wrap *')].filter((el) => { const b = el.getBoundingClientRect(); return b.height && b.bottom > foot.top + 0.5; }).map((el) => el.className).slice(0, 3);
  const bad = [];
  if (r.top < 0 || r.bottom > window.innerHeight) bad.push('off screen');
  if (m.scrollHeight > m.clientHeight + 1 || c.scrollHeight > c.clientHeight + 1) bad.push('scrolls');
  if (spill.length) bad.push('spills: ' + spill.join(','));
  if (clipped.length) bad.push('clipped: ' + clipped.join(','));
  if (overFoot.length) bad.push('over footer: ' + overFoot.join(','));
  const small = smallText(m);
  if (small.length) bad.push('small text: ' + small.join(','));
  return { name, height: Math.round(r.height), top: Math.round(r.top), bad };
}
async function walk(label) {
  const out = [];
  for (const b of document.querySelectorAll('.dq-modal .modal-header-button')) b.click(); document.querySelectorAll('.dq-test-settings').forEach((m) => m.remove()); await new Promise((r) => setTimeout(r, 250));
  await p.ask();
  await sleep(350);
  const m = [...document.querySelectorAll('.dq-modal')].pop();
  const n = m.querySelectorAll('.dq-dot').length;
  for (let i = 0; i < n; i++) {
    m.querySelectorAll('.dq-dot')[i].click();
    await sleep(260);
    out.push(measureModal(`${label} q${i + 1} "${m.querySelector('.dq-sentence').textContent}"`));
  }
  m.querySelector('.dq-skip').click();
  await sleep(700);
  out.push(measureModal(`${label} closing screen`));
  m.querySelector('.dq-day-btn[aria-label="Previous day"]').click();
  await sleep(300);
  out.push(measureModal(`${label} yesterday`));
  m.querySelector('.modal-header-button, .modal-close-button').click();
  await sleep(300);
  return out;
}
async function review(label) {
  await p.openReview();
  await sleep(500);
  const v = app.workspace.getLeavesOfType('daily-questions-review')[0].view;
  const bad = [];
  for (const r of ['week', 'month', 'quarter', 'year']) {
    v.contentEl.querySelector(`.dq-seg-btn:nth-child(${['week', 'month', 'quarter', 'year'].indexOf(r) + 1})`).click();
    await sleep(250);
    const ce = v.contentEl;
    if (ce.scrollWidth > ce.clientWidth + 1) bad.push(`${r}: scrolls sideways`);
    const s = smallText(ce);
    if (s.length) bad.push(`${r}: small text ${s.join(',')}`);
    // Labels under a chart may not run into each other or past its edge.
    for (const svg of ce.querySelectorAll('.dq-chart svg')) {
      const box = svg.getBoundingClientRect();
      const xs = [...svg.querySelectorAll('.dq-xlabel')].map((t) => t.getBoundingClientRect());
      for (let i = 0; i < xs.length; i++) {
        if (xs[i].left < box.left - 1 || xs[i].right > box.right + 1) bad.push(`${r}: label past chart edge`);
        if (i && xs[i].left < xs[i - 1].right + 2) bad.push(`${r}: labels touch`);
      }
    }
    for (const el of ce.querySelectorAll('.dq-stat-value, .dq-card-top, .dq-head, .dq-seg, .dq-stat-label')) if (el.scrollWidth > el.clientWidth + 1) bad.push(`${r}: ${el.className} overflows`);
  }
  v.contentEl.querySelector('.dq-seg-btn:nth-child(2)').click();
  return { name: `${label} review tab`, width: v.contentEl.clientWidth, bad: [...new Set(bad)] };
}

const results = [];
const layouts = [['left sidebar open', true, false], ['both sidebars closed', false, false], ['both sidebars open', true, true]];
for (const [label, l, r] of layouts) {
  l ? app.workspace.leftSplit.expand() : app.workspace.leftSplit.collapse();
  r ? app.workspace.rightSplit.expand() : app.workspace.rightSplit.collapse();
  await sleep(400);
  results.push(...await walk(label));
  results.push(await review(label));
}
app.workspace.rightSplit.collapse();
app.workspace.leftSplit.expand();
// A long question, and twelve questions.
try {
  p.settings.questions = [{ text: 'be patient, kind and fully present with the people I love most, even on the hard days at home', key: 'patient' }, ...real];
  results.push(...(await walk('long question')).slice(0, 1));
  p.settings.questions = [...real, ...Array.from({ length: 12 - real.length }, (_, i) => ({ text: ['drink enough water', 'read the Bible', 'get outside', 'write something', 'call my parents', 'go to bed on time'][i % 6], key: `extra${i}` }))];
  const all = await walk('twelve questions');
  results.push(all[0], all[all.length - 2]);
} finally {
  p.settings.questions = real;
}
const bad = results.filter((x) => x.bad.length);
return { screens: results.length, bad, heights: results.filter((x) => x.height).map((x) => `${x.height}@${x.top}`).filter((v, i, a) => a.indexOf(v) === i), minFont };
