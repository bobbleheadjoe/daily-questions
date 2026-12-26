# Daily Questions

Marshall Goldsmith's Daily Questions, from his book *Triggers*, in Obsidian. Each day you ask yourself "Did I do my best to…?" about the things that matter to you, and rate your **effort, not the result**, from 1 to 10. Every score is saved in that day's daily note, and a Daily Questions tab charts how you're doing over the past week, month, quarter or year.

![Answering a question](screenshots/1-question-dark.png)

It works the moment you turn it on, in any vault. You don't need daily notes set up, or any tags, properties, folders or other plugins.

## Answer today's questions

Click the gauge in the ribbon, or run **Daily Questions: Answer today's Daily Questions** from the command palette. The questions come one at a time:

- Pick a score with the mouse, or press **1** to **9** (and **0** for 10). It's saved straight away and the next question comes up.
- **Skip** (or →) leaves a question for today. **Back** (or ←) goes back to the one before. Click a dot at the top to jump to any question.
- Missed a day? The arrows beside the date go back to yesterday or any day before it.
- If you've already scored a day, its scores are filled in, so running it again lets you change them.

When you're done, the last screen lists your scores and links to the note they're in. **See your charts** opens the Daily Questions tab.

![All done for today](screenshots/2-saved-dark.png)

## Where the scores go

Each score is a number property in that day's daily note, named after the question: answering "Did I do my best to find meaning today?" with a 7 puts `meaning: 7` in the note's properties. Nothing else in the note changes.

Daily Questions finds the daily note the same way the Daily notes and Periodic Notes plugins do, using their folder, date format and template. If the day's note doesn't exist yet, it's made from your daily note template, with `{{date}}`, `{{time}}`, `{{title}}` and `{{date:FORMAT}}` filled in just as the Daily notes plugin would. If Templater is set to run on new files, it fills in its own parts too, and Daily Questions waits for it to finish before saving your scores. With no daily notes plugin turned on, notes go in the vault's top folder, named like `2026-12-11`.

Because the scores are ordinary properties, you can also see and edit them in the note itself, or use them in Bases, Dataview or anything else that reads properties. Scores typed by hand as text (`wife: "8"`) are read as numbers too.

## Review how you're doing

Run **Daily Questions: Open Daily Questions**, or press **See your charts** at the end of the questions. Each question gets a card with its average and a chart. Switch between:

- **Week:** the past 7 days, one bar a day, with the score on each bar
- **Month:** the past 30 days, one bar a day
- **Quarter:** the past 13 weeks, one bar a week (that week's average)
- **Year:** the past 12 months, one bar a month (that month's average)

The dashed line is the average for the whole range. Beside each average is how much it has moved since the range before. Along the top are your average across all the questions, how many days you answered, and your streak. Hover over a bar to see its date and score. The charts use your theme's colors, so they fit any theme, light or dark.

![The past month](screenshots/3-review-month-dark.png)

![The past year](screenshots/5-review-year-dark.png)

## Your own questions

The first time it runs, Daily Questions starts you off with Goldsmith's six:

| Did I do my best to… | Saved as |
| --- | --- |
| set clear goals | `goals` |
| make progress toward my goals | `progress` |
| find meaning | `meaning` |
| be happy | `happy` |
| build positive relationships | `relationships` |
| be fully engaged | `engaged` |

Change them in **Settings → Daily Questions**. You can reword any question, change the property it's saved under, put them in a different order, remove them, or add your own (the property name is filled in for you from the wording). Removing a question never touches the scores already in your notes.

If your daily note template already has empty properties for your questions, **Use my template** turns them into your list in one go, in the same order. It skips properties that hold anything other than scores in your existing notes, like dates, text or true/false checkboxes. **Use Goldsmith's six** puts the original six back. Both have an Undo.

![Settings](screenshots/6-settings-light.png)

## Using LifeHQ?

Daily Questions recognises LifeHQ's daily note template the first time it runs and asks LifeHQ's seven questions instead of Goldsmith's: grow spiritually, love my wife, love my kids, be a good friend, learn something, create something, and exercise. They're saved under the same properties LifeHQ already uses (`spiritual`, `wife`, `kids`, `friend`, `learn`, `create`, `exercise`), so the scores you've logged by hand show up in the charts straight away, and what you answer here for those seven shows up on LifeHQ's Daily Questions Dashboard canvas too.

To make the questions your own:

- **Reword or reorder them** in Settings → Daily Questions. Keep the property names, and nothing else needs to change.
- **Add or swap a question:** add the new property to your Daily Notes Template, then press **Use my template** in Settings → Daily Questions to pick it up. To chart it on the Daily Questions Dashboard canvas as well, copy one of its cards and change the property name in it.

## Privacy

Everything stays in your vault. Daily Questions doesn't connect to the internet.

## Install

1. Download `main.js`, `manifest.json` and `styles.css` from the latest release.
2. Put the three files in a new folder in your vault at `.obsidian/plugins/daily-questions/`.
3. Turn on **Daily Questions** in Settings → Community plugins.

## About

Daily Questions is a gift from [Practical PKM](https://practicalpkm.com). MIT License.
