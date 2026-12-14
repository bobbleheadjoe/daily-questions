# Testing Daily Questions

`npm test` (or `node test/unit.test.mjs`) checks the parts that don't need Obsidian: picking the starting questions (including against the frontmatter and date tokens of LifeHQ's daily note template, in `fixtures/`), reading a template's properties, property names, reading scores, the week/month/quarter/year windows and their bars, streaks, daily note paths both ways, and filling a template's `{{date}}` tokens.

The rest runs in a hidden copy of Obsidian 1.15.1. **Never against a real vault.**

## Set up

1. `npm run build`.
2. Make throwaway vaults in a scratch folder, each with `main.js`, `manifest.json` and `styles.css` in `.obsidian/plugins/daily-questions/`, `{"nativeMenus": false}` in `.obsidian/app.json`, and the plugin ids in `.obsidian/community-plugins.json`:
   - **Empty**: nothing else. Checks that it works with no setup at all (Goldsmith's six, notes in the top folder).
   - **LifeHQ**: a copy of LifeHQ's `Daily Notes/`, `Templates/Daily Notes Template.md`, `.obsidian/plugins/periodic-notes/` (with its `data.json`), `.obsidian/daily-notes.json` and `.obsidian/core-plugins.json`. Plugins: `["periodic-notes","daily-questions"]`. Checks LifeHQ's seven are picked and its scores charted.
   - **Templater**: a copy of LifeHQ's `templater-obsidian` plugin, `.obsidian/daily-notes.json` set to folder `Journal/Daily` and template `Templates/Daily`, and a `Templates/Daily.md` with empty `goals:`/`progress:` properties, a `<% tp.date.now("dddd") %>` property, and a `<%* await new Promise((r) => setTimeout(r, 1500)) %>` line so Templater takes its time.
   - **Demo**: `Daily/` with made-up scores for Goldsmith's six over the past year and `.obsidian/daily-notes.json` set to folder `Daily`. Used for the screenshots, so none of Mike's own scores end up in them.
3. Make `<scratch>/userdata/`, copy the newest `~/Library/Application Support/obsidian/obsidian-*.asar` into it, and write `userdata/obsidian.json` as `{"vaults":{"d0e1f2a3b4c50719":{"path":"<vault>","ts":0,"open":true}}}`.
4. Launch hidden: `open -n -g -j -a /Applications/Obsidian.app --args --user-data-dir=<scratch>/userdata --remote-debugging-port=9395`, then **straight away** `node test/cdp.mjs 9395 test/js/hide.js` (invisible, click-through, can't take keyboard focus; it stops with an error if a window still has focus), then `node test/cdp.mjs 9395 test/js/enable.js`. `test/js/errors.js` starts collecting console errors; run it again at the end to read them.
5. To switch vaults: `node test/cdp.mjs 9395 test/js/quit.js`, point `obsidian.json` at the other vault, and launch and hide again. After a rebuild, copy the three files in and run `test/js/reload.js`.

Never open Obsidian's Settings window in the test copy: in 1.15 it's a separate window that takes keyboard focus. `test/js/settings.js` shows the plugin's settings tab inside the main window instead. Close dialogs with their close button or Escape, never by removing them from the page: that leaves Obsidian's keyboard handling behind and breaks the next dialog.

## The checks

- `node test/flow.mjs 9395` (Empty): answers with real key presses (1–9, 0, ←, →, two keys in quick succession), checks each score lands in the note as a number, the closing screen, Enter → the charts, pre-filled scores on reopening, yesterday with ◀, and the notice on Escape.
- `node test/flow-lifehq.mjs 9395` (LifeHQ): a new note made from LifeHQ's template (every line of the template kept, its `{{date:…}}` filled in, `spiritual: 8` in the properties), then a changed score in an existing note with nothing else in it moving. Puts the note back afterwards.
- `node test/keyboard.mjs 9395` (any): keyboard only. Tab stays inside the dialog, Space on a number scores it, Enter moves on, Enter on ◀ changes day, Escape closes, and Tab + Enter work in the review tab.
- `node test/cdp.mjs 9395 test/js/templater-on.js`, then `node test/templater.mjs 9395` (Templater): two quick scores on a new note that Templater is still filling in. Both survive, and with the wait for Templater switched off, the check on closing still puts back what Templater wrote over.
- `node test/cdp.mjs 9395 test/js/fit.js` (any): every screen at 1204 × 642 (Mike's screencast window) with the left sidebar open, both closed and both open, plus a very long question and twelve questions. `bad` must be empty: nothing may scroll, spill, run into the footer, sit off screen, or use text under the theme's small UI size (13px). The review tab may scroll down but never sideways, and no chart labels may touch.
- `node test/cdp.mjs 9395 test/js/settings.js` then `test/js/settings-flow.js`: add a question (property name filled in), a duplicate property name refused, reorder, remove + Undo, Goldsmith's six + Undo, Use my template. Leaves the questions as it found them.
- `node test/screens.mjs 9395 screenshots` and `… screenshots light` (Demo): the README screenshots, saved at 1x.
