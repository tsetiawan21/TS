# The Tri-Wheel (version 2.9)

Twenty-one traits in three circles of seven. The engine is `window.TS_PILLARS` in `www/shared/ts.js`. The Gothic Neon theme is `www/shared/tw.css`.

**Status: step 1 of 4 (engine and theme). Nothing is wired yet, so nothing on screen changes.** The engine sits idle until a screen calls `recordEvent`. Step 2 builds the wheel in the hub, step 3 wires the apps to the engine, step 4 turns the Sins into Forge bosses.

## Calling it (one line from any screen)

```js
TS_PILLARS.recordEvent('lesson.done', { uid: 'lesson:' + id });      // returns { ok, applied, capped, dup }
TS.toast(TS_PILLARS.say(res));                                       // "+2.0 Diligence · +1.0 Adaptability · +1.0 Obsession"
TS_PILLARS.getState();                                               // everything a screen needs to draw the wheel
TS_PILLARS.getNetAlignment();                                        // -100..100
```

- **uid** makes an event count once however many times the code runs (a re-render, a reload). Use a stable id: `'lesson:' + id`, `'lock:' + startMs`, `'trade:' + id`. Remembered for 21 days.
- **w** (optional, 0.25 to 3) scales the points, for example a longer session.
- **note** (optional, 80 characters) shows in the trait's activity list. **src** defaults to the event's app.
- Every call reads the stored state fresh and saves through `TS.wr`, so seven screens can record without overwriting each other. A full phone returns `{ ok: false }` and changes nothing.
- Also: `getTrait(id)`, `recent(id, n)` (the activity list for a trait), `sources(id)` (what raises or lowers it), `onChange(fn)`, `erase()`.

## Stored data: one key, `pillars.v1`

```json
{ "v": 1, "day": "2026-12-04",
  "t":   { "diligence": { "val": 23.4, "xp": 120, "at": 1764850000000, "n": 12 }, "...21 traits..." : {} },
  "cnt": { "lesson.done": 3 },
  "log": [[1764850000000, "lesson.done", "goals", [["diligence", 1.8], ["sloth", -0.9]], "note"]],
  "seen": { "lesson:Economics#12": 1764850000000 } }
```

- `val` is the score, 0 to 100 (for a Sin it is the Corruption). `xp` is lifetime points (Virtues and Factors). `at` is the last time it rose. `n` counts the events that touched it.
- `cnt` is today's count per event (for the daily limits). `log` keeps the newest 300 rows. `seen` keeps up to 600 uids.
- It is a normal key, so the safety copies, backups and **Delete all copies / Erase** already cover it. Data saved by a newer version is read but never overwritten.

## What `getState()` returns

```js
{ v: 1, at: <ms>, day: 'YYYY-MM-DD',
  circles: { virtue: { id, name, short, kind: 'level'|'debt', traits: [ids], avg }, sin: {...}, factor: {...} },
  traits:  { diligence: { id, circle, name, kind, val, level, xp, glow, tier, tierName, opp, app, w, lore, last, n }, ... },   // glow 0..1 for the node, tier 0..4
  order:   { virtue: [ids], sin: [ids], factor: [ids] },
  alignment: { score, pos, neg, band },        // band: Radiant, Ascendant, Tempered, Balanced, Tempted, Fallen, Consumed
  today:   { day, counts },
  log:     [ { at, type, label, src, d, fx: [{ id, d }], note } ]   // newest first, 30 rows
}
```

`getState()` only looks: it works out the fading for the days that passed but writes nothing. `recordEvent` settles it and saves.

## The 21 traits

**The 7 Heavenly Virtues** (earned)

| Trait | Opposite | Work on it in | Weight in alignment |
|---|---|---|---|
| Humility | Pride | coach | 1 |
| Charity | Greed | cash | 1 |
| Chastity | Lust | forge | 1 |
| Gratitude | Envy | today | 1 |
| Temperance | Gluttony | cash | 1 |
| Patience | Wrath | trading | 1 |
| Diligence | Sloth | goals | 1 |

**The 7 Deadly Sins** (a debt: rises when you slip, fades, repaid by the opposite virtue)

| Trait | Opposite | Work on it in | Weight in alignment |
|---|---|---|---|
| Pride | Humility | coach | -1 |
| Greed | Charity | cash | -1 |
| Lust | Chastity | forge | -1 |
| Envy | Gratitude | today | -1 |
| Gluttony | Temperance | cash | -1 |
| Wrath | Patience | trading | -1 |
| Sloth | Diligence | goals | -1 |

**The 7 Human Factors** (earned)

| Trait | Opposite | Work on it in | Weight in alignment |
|---|---|---|---|
| Talent | - | goals | 0.5 |
| Luck | - | trading | 0 |
| Ego | - | trading | -0.75 |
| Motivation | - | today | 0.5 |
| Adaptability | - | berserker | 0.5 |
| Obsession | - | goals | 0.25 |
| Discipline | - | forge | 1 |

Net alignment is the weighted average of the good traits minus the weighted average of the bad ones (so +100 means every good trait full and every bad one empty). **Ego** counts against you and **Luck** counts for nothing, because you cannot earn it.

## What moves the wheel

Nine events are exactly what you specified (they cover 11 of the 21 traits). The other thirteen are my proposals, so that no node stays dark. Each one names a signal that already exists in the code, but several still need a small hook in step 3.

| Event | App | Moves (base points) | Per day | Yours or proposed | Where the signal already exists |
|---|---|---|---|---|---|
| `focus.complete` Held a lock or focus window to the end | forge | Discipline +3, Chastity +2 | 4 | yours | a lock window that ends without LK.breakNow |
| `lock.bypass` Ended a lock early | forge | Sloth +4, Lust +3 | 3 | yours | LK.breakNow succeeds (v-lock.js) |
| `budget.kept` Stayed inside a budget | cash | Temperance +3, Patience +2 | 2 | yours | Cash budget() against the month so far |
| `budget.broken` Went over a budget | cash | Greed +3, Ego +2 | 2 | yours | Cash budget() overspent |
| `rule.followed` Followed the stop-loss and the plan | trading | Temperance +3, Patience +2 | 3 | yours | a trade with no mistake tags and the risk gate passed |
| `risk.broken` Oversized or impulsive entry | trading | Greed +4, Ego +3 | 4 | yours | mistake tags oversized, ignored |
| `lesson.done` Finished a lesson | goals | Diligence +2, Adaptability +1, Obsession +1 | 8 | yours | markDone(id, true) in goals/app.js |
| `workout.done` Finished a workout | berserker | Diligence +2, Adaptability +1, Obsession +1 | 3 | yours | finishWorkout() in berserker |
| `priority.skipped` Let a daily priority slide | today | Sloth +3 | 3 | yours | a day that closes with a pillar undone |
| `priority.done` Finished a daily priority | today | Diligence +2, Discipline +1 | 3 | proposed | a pillar done on Today |
| `trade.revenge` Took a revenge trade | trading | Wrath +4, Ego +2 | 3 | proposed | mistake tag revenge |
| `trade.fomo` Entered on FOMO | trading | Envy +3, Greed +1 | 3 | proposed | emotion fomo or mistake tag chased |
| `trade.overtraded` Overtraded the day | trading | Gluttony +3 | 2 | proposed | mistake tag overtraded |
| `trade.moved_sl` Moved a stop to avoid being wrong | trading | Pride +3, Ego +1 | 3 | proposed | mistake tag moved_sl |
| `review.done` Wrote an honest review | coach | Humility +3, Motivation +1 | 2 | proposed | a trading day closed with a reflection |
| `gift.logged` Gave to someone | cash | Charity +4 | 2 | proposed | a Cash expense in a giving category |
| `gratitude.logged` Wrote down something to be thankful for | today | Gratitude +3 | 1 | proposed | a daily note on Today |
| `pr.set` Set a personal record | berserker | Talent +3, Motivation +2 | 3 | proposed | a new PR in berserker |
| `lesson.mastered` Mastered a lesson | goals | Talent +2 | 4 | proposed | a Learn level checkpoint passed |
| `windfall` Caught an outsized win by the rules | trading | Luck +3, Ego +1 | 2 | proposed | a trade of 3R or more, no mistake tags |
| `streak.milestone` Hit a streak milestone | today | Motivation +3 | 2 | proposed | a 7, 30 or 100 day streak |
| `day.perfect` Finished every daily priority | today | Motivation +2, Discipline +1 | 1 | proposed | all three pillars done on Today |

## The dials (`TS_PILLARS.K`)

| Dial | Value |
|---|---|
| `FLOOR` | 0.25 |
| `SIN_FLOOR` | 0.5 |
| `REPAY` | 0.5 |
| `SIN_DECAY` | 0.04 |
| `GRACE` | 3 |
| `DECAY` | 0.01 |
| `XP` | 10 |
| `MAXDAYS` | 90 |

- A Virtue or Factor gains less the closer it gets to 100 (down to `FLOOR` of a full step). A Sin grows more slowly the higher it already is (down to `SIN_FLOOR`).
- A Virtue's gain pays its opposite Sin down by `REPAY` of the gain. That is the boss weakness in step 4.
- A Sin loses `SIN_DECAY` of itself every day. A Virtue or Factor holds for `GRACE` days after its last gain, then loses `DECAY` a day.
- Why the Sins fade: a score that only ever rises punishes you for logging honestly, and then you stop logging. Set `SIN_DECAY` to 0 to switch it off.

## Privacy

`pillars.v1` stays on the phone. The Coach brief you paste into a chat is built from specific keys and does not include it. It is in backups and safety copies like all your data. Keep it out of any AI request, as with Battle and Cash.

## The theme (`tw.css`)

- Tokens: `--bg-void` #000000, `--surface-card` #0a0a0c, `--border-ink` #ffffff. Virtues `--c-virtue` #ffd700 with `--glow-virtue` #00f0ff. Sins `--c-sin` #ff2a55 with `--glow-sin` #39ff14. Factors `--c-factor` #9d4edd with `--glow-factor` #4cc9f0.
- Everything lives under `.tw` and sets pure black whatever the system theme is. Put `tw-c-virtue`, `tw-c-sin` or `tw-c-factor` on an element to set its ink and glow. The wheel uses `.tw-wheel`, `.tw-node` (set `--lv` 0 to 1 for the glow), `.tw-link-o/i` (the double line), `.tw-sheet` and `.tw-boss`.
- `ts.css` imports it, so Today, Coach and Cash get it. The hub and Forge have their own stylesheets and load `tw.css` directly.
- `check.mjs` fails the build if `tw.css` gets a global rule, an undefined variable, a changed palette, or if any neon hex appears anywhere else. Use the tokens.

## Where step 3 hooks in

| App | Hook | Event |
|---|---|---|
| Goals | `markDone(id, true)` | `lesson.done` (`lesson.mastered` from a Learn checkpoint) |
| Berserker | `finishWorkout()`, the PR path | `workout.done`, `pr.set` |
| Forge | `LK.breakNow`, a lock window ending | `lock.bypass`, `focus.complete` |
| Trading | mistake and emotion tags, the rule gate, a closed day | `risk.broken`, `trade.revenge`, `trade.fomo`, `trade.overtraded`, `trade.moved_sl`, `rule.followed`, `review.done`, `windfall` |
| Cash | `budget()` over or under, an expense in a giving category | `budget.kept`, `budget.broken`, `gift.logged` |
| Today | a day that closes, a pillar done, a note saved, a streak | `priority.done`, `priority.skipped`, `day.perfect`, `gratitude.logged`, `streak.milestone` |
