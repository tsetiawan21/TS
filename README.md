# TS: seven apps in one APK (version 2.9)

**Today** (daily scorecard across everything), **Coach** (analysis of your own data), **Goals** (MBA study planner, **Learning Path**, timer, stats), **Trading** (routine tracker), **Berserker** (training), **Forge** (life reset and daily discipline, with **App Lock** and **Battle**), **Cash** (what you spend, invest and earn each month, and what you have). Everything works offline and keeps its data on your phone. Strictly black, white and grey.

## What is new in version 2.9 (in progress): the Tri-Wheel
Twenty-one traits in three circles of seven: the Heavenly Virtues, the Deadly Sins and the Human Factors, in a Gothic Neon theme. **Step 1 of 4 is in this build: the engine and the theme. Nothing is wired yet, so nothing on screen changes.** Step 2 builds the wheel and the trait sheet in the hub, step 3 connects the apps, step 4 turns the Sins into Forge bosses.
- `TS_PILLARS` (in `shared/ts.js`): `recordEvent`, `getState`, `getNetAlignment`. State is one key, `pillars.v1`, saved through `TS.wr`, so it is checked on write, copied by the safety net and carried in backups. Sins fade 4% a day and are paid down by their opposite virtue.
- `shared/tw.css`: the neon tokens and wheel, sheet and boss components, all under `.tw`. `ts.css` imports it.
- `scripts/test-pillars.mjs` (scoring, fading, limits, storage faults, two screens at once) runs before every build, and `check.mjs` now also guards the stylesheet and keeps the neon colours in one file.
- Full schema, the event table and the tuning dials: `docs/PILLARS.md`.

## What is new in version 2.8: your data cannot quietly disappear
2.8 changes nothing you see day to day, except a new **Data safety** card on Today and a thin bar that appears only when TS needs you to look at your data. Everything it does is about one promise: **one bad save, one lost write or one buggy screen can no longer erase your data without you being told and being able to get it back.** Your existing data is read and written exactly as before (the same keys and the same text, checked byte for byte against 2.7), so installing 2.8 over 2.7 keeps everything.

**Why data used to vanish, and what was fixed**
- The training app was first written for a place that has a special storage object. A phone's WebView does not have it, so every save failed silently. That was fixed in 2.7 with ordinary phone storage. 2.8 closes the other ways the same silence could still hide a loss.
- **A value that could not be read** used to be replaced by an empty one on the next save, with no copy. Now the unreadable text is kept (Today shows it), that part starts fresh, and TS offers to restore it from the copy made before the damage.
- **A save that failed** (for example, the phone was out of space) used to look like it worked. Now every save is checked by reading it back, and a bar appears at the top the moment one fails.
- **The phone losing your last few changes** when the app is closed or killed. TS keeps its own copies and notices when a copy is newer than what the phone kept, then offers to restore it.
- **Restore** used to let a screen that still held old data save it over the restored data. Now every screen is blocked from saving while a restore runs, what was on the phone is set aside first, and a restore that cannot finish puts everything back exactly as it was.
- **Trade screenshots** were not in backups. They are now (backup file version 2). Version 1 backup files still restore.

**Data safety card (Today, near the bottom)**
- **Safety copies**: TS copies all your data into the app's private files a few seconds after you change something and whenever you leave the app. It keeps the newest 4, one per day for 14 days, and any copy it set aside because something looked wrong (for example a value that suddenly got much smaller), for 30 days. Copies are checked by a checksum when read.
- **Make a copy now**, **Restore from a copy** (whole app, or just the one part that was damaged) and **Delete all copies**.
- **Storage used**: all apps share about 5 MB of phone storage for this data. The card shows how full it is.
- **Erase is honoured**: Erase in Forge, Battle or Cash also clears the copies of that data. Older copies of data you only edited stay until they age out, or use **Delete all copies**.
- Copies live **inside the app**, so uninstalling TS or clearing its storage deletes them too. **They do not replace Export backup.** Keep an exported file off this phone.

**Also in 2.8**
- The address the app's data is stored under is now pinned in `capacitor.config.json` (`https://localhost`). It was already the default; pinning it means a later change cannot make the app look empty.
- `package-lock.json` is added and the build uses `npm ci`, so every build installs exactly the versions that were tested. If you change `package.json`, run `npm install --package-lock-only` and commit the lock file.
- `scripts/test-safe.mjs` (110 checks of corrupted values, full storage, restores, erase and backups) now runs before every build, together with `scripts/check.mjs` (631 checks). `scripts/ui-smoke.mjs` clicks through the new screens in a pretend browser; it needs `npm i --no-save jsdom` and is not part of the build.

**What 2.8 could not test, because it was built without an Android phone or the Android SDK:** the file plugin on a real device, the bar and card on real screens, and install-over-2.7 on your phone. `docs/UPGRADE-PLAN.md` has a 10-minute checklist for these. Do the first step (export a backup) before installing.

## What is new in version 2.7: Battle goes everywhere, with armor
In 2.6 the stand-firm screen only came when you opened Forge. In 2.7 it stands with you **wherever you open TS**, it shows **your own reasons**, it lets you **call or message one person you trust** with one tap, and every clean day builds **armor** (the Armor of God). **Today** now shows your Battle too. The other apps are not changed.

**The stand-firm screen, on every tab**
- When you open TS, or come back to it from another app, the screen comes up **over whichever tab you are on** (Today, Coach, Goals, Trading, Berserker, Forge or Cash), including the bottom bar, until you tap **I am standing firm**. The same rules as before apply: **Every time** (not again within 10 min, 30 min, 1 hour or 2 hours), **Once a day**, or **Off**.
- **Battle > Reminders > Where**: **Anywhere in TS** (the new default) or **Only in Forge** (the way 2.6 worked). If you do not want it on every open, switch to **Only in Forge** or make the gap longer.
- The Android back button closes the screen first. A tap on a Battle notification still goes straight to Battle with nothing on top.

**Why I fight, and my person** (Battle > My why and my person)
- Write **one to three reasons** in your own words (up to 140 characters each, for example "My family deserves the best of me"). They show on the stand-firm screen and on the urge screen, above the verse, so you see them before you scroll.
- **My person**: a name and a phone number. The urge screen then has **Call (name)** and **WhatsApp (name)**; the WhatsApp message is already written ("Hi Daniel, I am having a hard moment right now. Can you pray for me and talk for a few minutes?"). A number that starts with 0 is read as an Indonesian number (+62). The number stays on this phone. **Try the call** and **Try WhatsApp** buttons let you test it when you are calm.
- **Lock my apps for 30 minutes**: on the urge screen, one tap locks the apps you chose in Forge > Lock (social media and so on). You need to choose the apps there first.

**Armor of God**
- Seven pieces from Ephesians 6:14-18 (KJV): **Belt of truth** (1 day), **Breastplate of righteousness** (3), **Shoes of peace** (7), **Shield of faith** (14), **Helmet of salvation** (30), **Sword of the Spirit** (60), **Prayer** (90).
- You earn them from your **days kept**: every clean day added up, this run and the runs before it. **A fall never takes a piece away.** Your days clean still start again at day 0; your armor does not.
- When you earn a piece, a short **"New piece: ... You earned it."** shows on the stand-firm screen and in Battle, with **Got it**. The pieces are drawn as simple black and white icons, in the Battle tab and as a small strip on Today.

**Daily practice, and what the last weeks say**
- The focus sin of the day has a **Mark practice done** button (you do the practice, then tick it). **This week** shows how many of the 7 days you did it.
- **Danger hours**: when at least 5 urges and falls are logged and most of them fall in the same three hours, Battle tells you which hours and suggests keeping the phone out of the bedroom or locking your apps before then.
- **Last 28 days** (after at least 6 marks): the sin you fell to most, with a weapon for it, and one you held every time.

**Today tab (the hub)**
- A new **Also in TS** group: the **Battle card** (days clean, best run, the armor strip, the next piece, **I feel an urge**, **Open Battle**), a **Forge** row (percent done today, streak) and a **Cash** row (budget left, On pace or Over budget; hidden amounts stay hidden). A part only shows if you already use it, and Today only reads that data; it never creates it.

**Good to know**
- To show the screen at once, TS **loads Forge quietly at launch** when Battle is on, the screen is not Off and "Where" is Anywhere in TS. If you choose Only in Forge or Off, it goes back to loading Forge only when you open it.
- Reasons, person and armor progress are saved in the same Battle key (`forge.battle.v1`), are part of the Today backup, and are never in the coaching brief that Forge copies for an AI. **Erase Battle data** removes them too.
- The call, WhatsApp, app lock and the screen over the bottom bar need the **installed Android app**. In a browser the buttons are there but a browser cannot place a call or lock apps. They were tested against pretend plugins, not on a real phone yet.
- The verses are the **King James Version**, written from memory (including the Ephesians 6 verses on the armor); please check them against your Bible and tell me if a word is different.
- Battle is **a tool to keep count and keep your head clear. It is not a treatment.** If it feels out of control, please talk to someone you trust (a pastor, a counsellor, a doctor).

## What is new in version 2.6: Battle (in Forge)
**Battle** is a new button in Forge, right after Today. It is for fighting the habits that hold you back, and for becoming the best version of yourself: **stop PMO**, and the **seven deadly sins**. When you open Forge, a full screen says **"Stop PMO. Stand firm today."**, shows how many days you have been clean and gives you a Bible verse. Nothing in the other apps is changed.

**When you open Forge**
- The **stand-firm screen** shows the words, your **days clean**, the next milestone and a **verse (KJV)**. Tap **I am standing firm** to go on, or **I feel an urge** to start the urge timer. The Android back button closes it.
- **How often** (Battle > Reminders): **Every time** you open Forge (but not again within 10 min, 30 min, 1 hour or 2 hours; the default is 30 minutes), **Once a day**, or **Off**. Each time you see it, the verse is a different one.
- It only shows when the Forge tab is the one on screen, never while Forge loads in the background. A tap on a Battle notification goes straight to Battle, with no screen on top.
- Before you start counting it is only an invitation (**Start today** or **Not now**), and it comes once a day.

**The Battle tab**
- **Days clean**: counted from the day you start. The day you start (or fall) is **day 0**; the number goes up at midnight. Milestones: 1, 3, 7, 14, 21, 30, 60, 90, 180, 365 days, then every year. Your **best run** is kept even after a fall.
- **I feel an urge**: a 10-minute timer with a verse and five small steps you can tick (put the phone down, cold water, pray...). **Give me 10 more minutes**, **I made it**, or **I fell**. Closing the screen early does not count as a win.
- **I fell**: pick a reason (8 to choose from) and **Today** or **Yesterday**. The count starts again, your best run stays, and the word is **"A fall is not the end"**, not shame. **Undo** works for 2 minutes.
- **The seven sins**: Pride, Greed, Lust, Envy, Gluttony, Wrath, Sloth. Every day mark each one **Held** or **Fell** (today, or yesterday if you forgot). One sin is the **focus of the day** (Sunday Pride, Monday Greed, Tuesday Lust, Wednesday Envy, Thursday Gluttony, Friday Wrath, Saturday Sloth) with a weapon for it. Tap a sin to see what it is, **3 signs** to notice it, **3 weapons** (and the opposite virtue: Humility, Generosity, Purity, Kindness, Self-control, Patience, Diligence), and **verses**.
- **This week**: a grid of the seven sins over seven days, totals, urges you got through, the pattern behind your falls (for example "Late at night") and the recent list.
- **Verse of the day**, with **Next verse** and **Copy**.
- **Today tab**: a Battle card with the days clean, the best run, a verse and two buttons (**I feel an urge**, **Open Battle**).

**Settings (Battle > Reminders)**
- **Night verse** (off until you turn it on): a notification with a verse, **one hour before your bed time** (never during a work shift), or at a time you choose. It only uses verses that do not name the struggle, so it is safe on a lock screen. The words "Stop PMO" are never in a notification.
- **Show Battle**: switch the whole thing off (the card and the screen go away; your data stays). **Erase Battle data** needs two taps, and **Erase all Forge data** in Forge settings erases Battle too.

**Good to know**
- Battle is saved in its own key, `forge.battle.v1`, which only `battle.js` writes. It is **part of the Today backup** (restoring a backup replaces it), and it is **never in the coaching brief** that Forge copies for an AI. Night-verse reminder ids are 700910 to 700919, inside the Forge block; Forge and Goals leave them alone.
- The verses are the **King James Version**. I wrote them from memory and the tests check their structure, but I could not check every word against a printed Bible. If a word is different from yours, change it in `www/apps/forge/battle-data.js` (or tell me).
- The list of seven sins is church tradition. The screens connect each one to Bible verses on the same theme. They are not a diagnosis of anything.
- Battle is a **tool to keep count and keep your head clear. It is not a treatment.** If it feels out of control, please talk to someone you trust (a pastor, a counsellor, a doctor). You do not have to carry it alone.
- Everything works offline. Not yet tried on a real phone: the Android back button and the real notifications (they were tested against a pretend plugin).

**Tested:** the counting rules on their own (200 checks, run again in three time zones, two of which change their clocks), a click-through in a desktop browser (the stand-firm screen and when it must not show, the urge timer, slips and undo, the seven-sins board, verses, settings, night verse, erase, damaged data), inside the hub (background loading, a tapped notification, the back button, switching tabs during an urge), reminders against a pretend plugin (Goals and Forge re-planning leave the night verses alone), backup and restore, and layout at five phone widths in light and dark (only black, white and grey, readable contrast, buttons big enough for a thumb).

## What is new in version 2.5: Cash (the seventh tab)
Cash shows what you **spend, invest and earn** each month, and **how much money you have now**. It is the new **Cash** button (wallet icon) in the bottom bar. To fit seven buttons on a small phone the labels are no longer all capitals. Nothing in the other apps is changed, except that Goals now leaves the Cash reminder alone when it re-plans its own.

**Start**
1. Open **Cash**. The first time, a **Start here** card asks how much you have in each place right now (Cash, Bank, E-wallet, Investments). Fill what you know and tap **Save**, or skip it and start from zero. You can change the starting amounts later in **Accounts**.
2. Tap the **+ Add** button each time you spend or earn something: amount, category, account, a note if you like. The date is today; **Yesterday** or any earlier day is one tap away. The amount box puts the dots in for you and **000** adds three zeros.
3. After every save a bar at the bottom offers **Undo**.

**The four tabs**
- **Month**: **You have now** is everything you have, split into **Ready to use** (cash, bank, e-wallet; what you owe on a card or paylater counts as minus) and **Invested**. Under it: **Spent** this month (with a budget bar if you set one, and "About X a day for the next N days"), Today, Income, **Invested** (put in minus taken out), **Value change** (what your investments gained or lost when you updated their value) and **Left from income** (income minus spent minus what you invested). Then **Where it went** (tap a category to see its entries), **Last 6 months** and **Day by day** with a plain sentence about your pace. The arrows show an earlier month and what you had at its end.
- **Entries**: everything you logged, newest first. Filter by All, Spent, Income, Invest or Move. The search box looks through every month. Tap an entry to change it, delete it (two taps, with Undo) or copy it to today.
- **Accounts**: every place you keep money, with its balance. Tap one to rename it, change its type, change its starting amount, **Update balance**, see its entries or archive it (an account with entries cannot be deleted, so the history stays true).
- **Settings**: currency (Rupiah, US dollar, Euro, Pound, Singapore dollar, Ringgit, Australian dollar, Yen), **Hide amounts** (dots instead of numbers; the eye button at the top does the same), **Daily reminder**, monthly **budget**, your **categories** (add, rename, delete; deleted ones become "Other"), **CSV export** and **Erase all Cash data** (two taps).

**How the kinds work**
- **Spent**: money leaves an account. **Income**: money comes into one.
- **Invest**: money moves from an account (Cash, Bank...) into an investment account. It is **not spending**; it still counts in what you have, under **Invested**. **Take out** moves it back.
- **Move**: money moves between your own accounts (Bank to Cash, for example). It is neither spending nor income.
- When what you hold in stocks, gold or crypto goes up or down, open **Accounts > Investments > Update balance** and type the new value. The difference is saved as one entry and shows as **Value change**, not as income. The same button fixes any other account when the real balance is different.
- The **budget** can be one number for the month, per-category limits, or both. With only category limits, the month budget is their sum.

**Good to know**
- **Daily reminder** (default 20:30) sends a notification that opens the Add sheet. It needs the Android app and the notification permission; in a browser it says so. Its id is 720001; Goals and Forge leave each other's reminders alone.
- **CSV export** (this month or everything) opens the Android share sheet, so you can save it to Drive or send it by email. In a browser it downloads a file.
- Cash is saved in one key, `cash.v1`, and is **part of the Today backup**, so back up now and then. **Restoring a backup replaces the Cash data** with the one in the backup.
- **Changing the currency does not convert amounts.** 100.000 rupiah becomes 100,000 dollars, so choose it once at the start.
- Amounts are kept in whole cents, so 0.10 + 0.20 is exactly 0.30. A single amount can be up to 1 trillion.
- If the stored data is ever damaged, Cash starts with the default accounts and categories instead of showing an error.

**Tested:** a full click-through in a desktop browser (add, edit, delete and undo, invest and take out, move, balance updates, budget, filters and search, accounts, categories, currency, hide, export, erase, reminders against a pretend notification plugin, light and dark, 320 to 412 px wide, only black, white and grey), the money rules with 200+ checks on their own, and the hub bar at five widths. The reminder, the Android share sheet and the back button were **not run on a real phone**, so after installing: add one entry, turn the daily reminder on, and check you get the notification.

## What is new in version 2.4: App Lock (Forge > Lock)
App Lock blocks the apps that pull you away (social media, videos, games). Pick them once; Forge locks them at night, during your shifts, in your deep work windows, or whenever you tap **Lock now**. When a locked app opens, Android takes you back to the home screen and shows a short message such as "Locked until 07:30 - Night". It is a new card on **Today** and **Reset** and a full **Lock** screen. Nothing in the other apps is changed.

**Set it up once (on the phone, after installing this build)**
1. Open **Forge > Lock**, tap **Choose apps** and tick the apps to block (the list shows the apps on your phone; **Add the suggested apps** picks the usual social and video apps). Add your browser too if you scroll in it: a website opens in any browser you did not choose.
2. Follow the steps on the Lock screen. In Android, open **Settings > Accessibility > Installed apps** (on some phones "Downloaded apps") and switch **TS App Lock** on. Android asks you to confirm.
3. If the switch is greyed out (Android 13 and newer, apps installed outside the Play Store): tap TS App Lock in the Accessibility list once and press OK on the message about a restricted setting; then tap **Switch is greyed out?** on the Lock screen, open **App info**, tap the three dots at the top right and choose **Allow restricted settings**, then go back and switch it on. (The menu item only appears after that first tap.)
4. Protect it from the battery saver, or Android may stop it: the Lock screen shows the exact setting for your phone brand (Samsung, Xiaomi, Oppo, Vivo, Huawei, others). Look for **Never sleeping apps / Autostart / Unrestricted**.
5. Check the lock works: tap **Lock now > 30 minutes**, open one of the chosen apps, and you should land on the home screen.

**What you can set**
- **Night lock**: from before bed (30 minutes to 1.5 hours, you choose) until after you wake (0, 30 or 60 minutes after). It follows your shifts like the rest of Forge: it never starts while you are still at work, and it ends later after a late shift.
- **Work lock**: during your shift hours (from the Goals planner). **Deep work lock**: during the deep work windows Forge plans around your shifts.
- **Lock now**: 30 minutes, 1, 2, 3 or 4 hours. A lock that is already running can only be made longer.
- **Ending early**: **With a wait** (a 60 second countdown, then type "unlock") or **Not allowed** (no early end; a lock you just started by hand can still be cancelled in the first 2 minutes).
- **Strict mode**: also blocks Android Settings and the app installers while a lock runs, so the lock is harder to switch off. Turn it on only if you mean it.
- **While a lock is running the rules can only get stricter.** You cannot switch a rule off, shorten the wind-down, take an app off the list, or erase the Forge data until it ends; adding apps, longer times and more rules is allowed. Otherwise "turn the rule off" would be a way round the wait.
- **This week** on the Lock screen shows how many times a locked app was opened and sent you home, which apps, and how many locks you ended early.

**How it works, and what it cannot do**
- Android may show a reminder from time to time that an accessibility service is running. That is Android's own notice for every such service.
- App Lock is a small Android accessibility service inside TS. It only learns which app just came to the front; it cannot read anything on your screen and sends nothing anywhere (the code is checked for this: `scripts/check.mjs` fails the build if the native code reads the screen or uses the network).
- The phone keeps the next 8 days of locks, so a lock works even when TS is closed. TS sends the plan again every time you open it (and whenever you change a rule, or a shift changes in Goals), so **open TS at least once a week**.
- It is a speed bump, not a vault. You can still switch the service off in Accessibility settings (with Strict mode on, Settings is blocked while a lock is running, but not between locks), uninstall TS or change the phone clock. Calls, emergency calls, the keyboard, the home screen and TS itself are never locked. In a browser (and on this preview page) nothing is blocked; locking only works in the installed app.
- **Restoring a backup replaces the lock settings** with the ones in the backup. Changing a shift in Goals moves the windows that follow it.
- **Check the release note.** The build adds the native part in its own step. If that part does not compile, the workflow still gives you an APK, without App Lock, and the release note says "App Lock (Forge > Lock): NOT included in this build". When it works the note says "included". In an APK without it, the Lock screen says so in plain words.

**Tested:** every screen in a desktop browser (light and dark, 320 to 390 px wide) against a pretend App Lock plugin that records each call, plus the lock logic (windows, shifts, early end, stricter-only rule) with 280+ checks, and the Java code against hand-written stand-ins for the Android classes. It was **not compiled against the real Android SDK and not run on a real phone** (this build has no Android SDK), so test it on your phone first: use step 5 above before you rely on it, and if the release note says "NOT included", send me the "Build debug APK" log.

## What is new in version 2.3: Forge follows your work shifts
Forge now plans around your two kinds of shift (morning shift: morning till evening, afternoon shift: afternoon till night) and your days off. **You plan the shifts once, in Goals > Planner; Forge reads them** and never changes them. Nothing in the other apps is changed.

- **One shift calendar.** For each day Forge uses the shift you planned in Goals. If Goals has nothing for a day, Today asks "Which shift is today?" and **Settings > Your next 7 days** lets you fill in the week. A shift planned in Goals always wins, so there is one place to change it (Forge has a button that opens the Goals planner). A day with no shift at all is treated like a day off.
- **Wake and bed time for each kind of day.** **Settings > Work shifts** holds a wake time and a bedtime for the morning shift, the afternoon shift and a day off. Forge suggests times from the shift hours in Goals (08:50 to 16:30 and 14:20 to 22:00 unless you changed them): wake 06:00 and bed 22:30 for the morning shift, wake 07:00 and bed 23:30 for the afternoon shift. Change any of them; **Use the suggested times** brings the suggestions back. On a work day the bedtime is never earlier than 45 minutes after the shift ends. The wake ritual is judged against the wake time of that day.
- **Reminders that fit the day.** Nothing while you sleep and nothing from 30 minutes before a shift until 30 minutes after it. Morning shift: morning reminder 30 minutes after you wake ("before work"), afternoon reminder 30 minutes after the shift ("after work"), night reminder 90 minutes before bed. Afternoon shift: a free-morning reminder, one 90 minutes before the shift, and a night reminder after work. Days off keep the times you chose. The weekly review moves out of work hours (or is skipped if that would be too close to bed) and replaces the night reminder when the two would be less than 30 minutes apart. Titles carry a short tag such as "after work". The next seven days are planned again every time you open Forge **and when a shift changes in Goals**.
- **Sleep that matches the shift.** Today shows the wake time, tonight's bedtime and the sleep planned, and says plainly when a night is short (under 7 hours), for example an afternoon shift followed by a morning shift. Settings lists the short nights in your pattern so you can move a time.
- **Deep work around the shift.** Today lists the free windows for deep work (before work and after work, leaving Goals' buffer for getting ready and the trip). Settings can give days off a bigger deep work goal.
- **Numbers by kind of day.** Stats and the weekly review show average completion on morning shift days, afternoon shift days and days off, and Forge's tips can point out when one kind of day is clearly weaker. The brief for Claude now includes your shifts, the next seven days and these averages.
- **Same every day.** Prefer the old way? Switch **Settings > Work shifts** to "Same every day": one wake time, one bedtime and fixed reminder times, exactly as in 2.2.

Assumptions: "morning shift" and "afternoon shift" use the shift hours from Goals; Forge never edits them. The suggested wake and bed times are starting points, not medical advice. Tested in a desktop browser (every screen, light and dark, 320 to 390 px wide, a fake notification plugin, shifts changed in Goals while Forge was open). It has not been run on a real Android phone: after installing, use **Settings > Send a test reminder** and check that one reminder arrives on a shift day.

## What is new in version 2.2: Forge
**Forge** is the sixth item in the bottom bar. It is the Forge Protocol (life reset, self-mastery and daily discipline) built as an app that works offline. Nothing in the other apps is changed or reset.

Assumptions worth knowing: Forge was added as its own bottom-bar item, not as a tab inside Goals. The app has no live AI inside it, so the coaching is rule-based (your own numbers and the protocol's rules); for deeper coaching it builds a **brief** you copy into a chat with Claude (see below). To move it into Goals instead, say so.

- **Today**: a score for the day, the message for the part of the day (morning, afternoon, night), seven daily rituals, three priorities (today, or tomorrow written the night before), a short log (sleep, minutes of deep work and learning, screen time, training) and a two-line evening review.
- **Scoring**: seven rituals (wake on schedule, no phone for the first hour, a 10-minute walk, one priority task, a deep work session, learning, review your day). Score bands: 0-39 Reset Required, 40-59 Inconsistent, 60-79 Improving, 80-94 Consistent, 95-100 Optimal Execution. A streak day is 60% or more. The weekly and monthly figures end yesterday, so a day still in progress never drags them down, and days before you started tracking are left out, not counted as zero.
- **Honest auto-ticks.** Some rituals tick themselves only from real data: deep work and learning from your Goals study time plus the minutes you log (learning counts from 10 minutes; Settings decides whether Goals study counts as deep work), the priority ritual when you tick one of your written priorities, wake on schedule from your sleep log (within 15 minutes of your target), review from the evening note, and training from Berserker. Automatic rows show an "Auto" tag and cannot be un-ticked by hand.
- **Light day**: one tap on a heavy day keeps four essentials (walk, priority, deep work, review) and halves the deep work goal. The goal is to keep the habit, not to go all-out.
- **Failure recovery**: when yesterday was under 60%, Today asks what got in the way (low motivation, unrealistic schedule, fatigue, something outside your control), answers with a calm message, offers a light day and gives one corrective action. It never shames you.
- **Reset tab**: the five phases (The Cleanse, The Narrow Focus, The Systems, Energy Audit, The Reintroduction) with key actions and the phase's reminder, a digital detox timer (12, 24 or 48 hours, one alert at the end), the brutal 24-hour time audit with history, your three biggest distractions, the environmental reset and sleep reset checklists, the energy audit (gainers and drainers) and the seven principles.
- **Mission tab**: one primary mission (health, wealth or skill) with a measurable target and a deadline, up to two supporting missions, progress against the time used (On track, Behind, Done), deep work on the mission, and your three priorities for the week.
- **Stats tab**: the protocol's ten figures: weekly performance, monthly progress, and eight tiles (daily completion, streak, deep work, learning, training, screen time, sleep consistency, primary mission), plus a 7-day bar chart, a 30-day heat map, habits that are slipping, the main obstacles and three corrective actions.
- **Review tab (weekly)**: the performance summary, the habit report, the energy audit, mission progress, three improvement actions and the eight questions, each with the matching numbers beside it. Saving it turns your answer to question 8 into next week's three priorities. A reminder appears on your review day, once the last review is six days old.
- **Reminders** (Android app): morning (Execution), afternoon (Accountability) and night (Reflection), each at most 120 characters with its title. At most three a day plus the weekly review, none between your bedtime and wake time, optionally weekdays only. Nothing is sent for something you already did that day: no morning reminder once you started, no afternoon reminder once the priority and deep work are done, no night reminder once the review is done. The next seven days are planned again every time you open Forge, so **open it at least once a week**. Forge's reminders use notification ids 700000 to 709999 and only ever cancel its own; Goals' clean-up was changed to leave that block alone. **Settings > Send a test reminder** confirms they arrive. Forge asks for notification permission when you open it, never while it loads in the background.
- **Ask Claude to coach you**: Forge copies a brief with the full Forge Protocol prompt plus your real numbers (last 7 and 30 days, rituals, sleep, mission, review answers) to paste into a chat with Claude. Nothing leaves the phone unless you send it.
- **Your data**: stored under `forge.v1`, included in **Today > Export backup** and restored with it. **Settings** can restart the numbers from today (logs are kept) or erase all Forge data (both ask twice). Forge is a coaching tool, not medical advice.

Tested in a desktop browser (every screen, light and dark, at 320, 360 and 390 px wide, with a fake notification plugin for the reminders). It has not been run on a real Android phone yet: after the first install, use the test reminder and check one morning reminder arrives.

Other fixes in 2.2: the toast message in Goals is now styled (it used to appear as plain text at the bottom of the screen), and the bottom bar fits six items down to 320 px wide.

## What is new in version 2.1: the Learning Path
**Goals > Learn** is a personal learning tracker with exactly eight categories and 323 lessons. Nothing you already have is changed: every existing lesson, completed lesson, study session, shift, setting and review date stays exactly as it was, and nothing is reset, deleted or duplicated.

| Category | Lessons | What it covers |
|---|---|---|
| Financial & Business Education | 77 | 18 subjects. 28 of your existing finance, business and strategy lessons are shown here with their progress kept, plus 49 new ones: personal finance, budgeting and debt, tax, investing, portfolios, company valuation, corporate finance, business models and wealth building, with Indonesian examples |
| Economics | 33 | Supply and demand, money, banks, inflation, growth, trade, inequality, development. Lessons where economists disagree say so |
| Philosophy | 30 | Greek, Indian, Chinese, ethics, logic, existentialism, Stoicism |
| Body Language | 30 | What research shows about nonverbal communication. Each lesson has an "Evidence and limits" note. Cues are signals, not mind reading |
| Art History | 36 | From cave art to contemporary art. Each lesson has "Look at these first" links to Wikimedia Commons image search, so you can see the works (needs internet) |
| Geopolitics | 39 | Facts, interpretations and predictions are labelled separately in every lesson. Use current, reliable sources for anything recent |
| Culinary Basics | 39 | Practical kitchen skills; every lesson ends with something to cook or practise |
| Psychology | 39 | Established findings versus theories versus popular myths. Education only, never diagnosis |

Each category has Beginner, Intermediate and Advanced levels. Each lesson shows its length and difficulty, learning objectives, an exercise, a 3-question check and resources.

- **Completion and mastery are separate.** A lesson is complete when you have studied its full time, or at least half of it and ticked the exercise (then tap Complete lesson), or passed the 3-question check (2 of 3). Opening a lesson never completes it. Mastery is tracked on its own: Not checked, Learning, Proficient, Mastered (two passes at least 7 days apart).
- **Level checkpoints** unlock at 60% of a level: a 6-question quiz, pass at 4.
- **Dashboard**: progress for each category, lessons completed and remaining, estimated weeks to finish, study time this week and in total, days in a row, active days in the last 4 weeks, hours by category, what is next in your plan, revisions due and milestones.
- **A weekly schedule across all eight categories.** Set the weekly learning time in **Learn > Week** (default 3h, from Off to 8h). It is added on top of your MBA study and your shifts, never over them. Each session is about one lesson, the planner picks the category you studied least recently, alternates reading with practical subjects, serves lessons you already started first, and adds one revision session a week (two if many are due). Existing roadmap lessons keep their normal schedule.
- **Missed sessions.** If a planned session did not happen, a gentle card offers a new time in your free hours. Accept it and that slot is reserved, or skip it. Nothing is lost from your history.
- **Reminders** (Android app, at most 3 a day, each kind can be switched off in Learn > Week): shortly before a session, when it starts, unfinished lessons once a week, an evening check-in that also covers a missed session, a weekly summary on Sunday evening, and milestones (each announced once).
- Today and Coach count learning time toward your weekly goal, and Coach reports on all eight categories.

## What is new in version 2
- **Today** is a real dashboard: a three-segment ring (study, training, trading), progress bars on each habit, a live "study session running" card that opens the timer, a This week summary, a 12-week consistency heatmap (tap any day for details), and a one-line daily note.
- **Bottom bar**: a sliding indicator, a badge on Today showing how many habits are still open, light haptic taps, and screens that always show fresh data when you switch to them (Coach and Today used to show stale numbers until reopened).
- **Coach > Trends**: study hours per week against your goal, your strongest weekday, the time of day you study most, how steady each habit has been over 28 days, and a weekly understanding trend.
- **Goals**: log a past study session by hand (forgot to start the timer), the timer now finishes on time even while you are on another tab and never logs more than the target, the screen stays on during a running session, and a vibration marks start and finish.
- **Safer backups**: Restore rolls back automatically if it fails halfway, and rejects files that are not TS backups.
- **Build**: the workflow checks the code for mistakes before the slow Android build, caches Gradle, skips builds for README edits, and stamps the build number at the bottom of Today so you can tell which version is installed.

## Build the APK (about 10 minutes, once)
1. Create a **private** repository on github.com. Keep it private: `debug.keystore` is inside.
2. Upload everything from this folder, including the hidden `.github` folder. Commit to `main`.
3. Open the **Actions** tab. The **Build APK** workflow runs by itself; wait for the green check.
4. Open the **Releases** page of the repository and download `TS.apk` on your phone, then install it (allow "install unknown apps" for your browser when asked).

Every later push builds a new APK. Install it over the old one: your data stays, because every build is signed with the same key and has a higher version number.

## First launch checklist
- Allow notifications when asked. In **Today > Backup and tools** tap **Test notification** to confirm it works.
- On Xiaomi, Oppo, Vivo or Samsung phones, set TS to "No restrictions" under battery settings, or reminders may arrive late.
- Open **Goals > Planner**, enter your shift hours, then pick Morning, Afternoon or Off for each day (Forge reads these too, so its reminders avoid your work hours). Tap any study block to see the exact lesson, what to learn, what to practise, how to split the minutes, and when you are done. **Syllabus** lists all lessons; edit `www/apps/goals/curriculum.js` to change them.

## Coach tab (analysis on your own data)
Runs on the phone, no internet, nothing sent anywhere. **Review**: weekly scorecard across study, training and trading, plus ranked findings (pace, neglected subjects, low understanding, best time of day, training vs study, rule adherence, costliest mistake). **Trends**: 12-week rhythm (see above). **Lab**: expectancy, profit factor, drawdown, equity curve, results by setup, session and instrument, discipline analysis, a Monte Carlo risk simulation on your own trades, and your demo gate checked against your journal. **Forecast**: whether each subject will finish before its roadmap deadline at your pace. **Claude**: builds a numbers-only report you can share into a Claude chat for deeper analysis.

## Spaced repetition (in Goals)
After each lesson session your understanding rating schedules a review: low means tomorrow, high pushes it out (1, 3, 7, 16, 35, 70 days). Due reviews appear at the start of your next study blocks with Remembered and Forgot buttons.

## Trading track (optional, in Goals)
Open **Goals > Planner** and set **Trading track** to 2h, 3h or 5h per week (Off by default). It adds study blocks and raises your weekly goal. 39 lessons in 6 modules, about 77 hours, from reality check and small-account maths to risk, writing one setup as exact rules, backtests, a journal routine, and demo-to-live gates. Home shows lessons done, weeks on target in a row, and your Trading tab journal (closed trades, rules followed). This is education, not financial advice. Most retail traders lose money, and no lesson guarantees profit.

## Backups (important)
Data lives only in the app (Cash included). Uninstalling or clearing app storage deletes it. Use **Today > Export backup** and save the file to Drive or email it to yourself. **Restore** loads such a file. Today reminds you when your last backup is a week old. Backups now also carry trade screenshots, and 2.8 keeps its own rolling copies inside the app (see **Data safety** on Today); those are deleted with the app, so an exported file is still your protection against losing the phone or uninstalling.

## Notes
- Android back button: returns to Today first, and only exits from Today.
- Berserker dates now use your phone's local day (previously UTC, which shifted workouts before 08:00 in UTC+8).
- Study counts as done on Today at 60 minutes by default; change it in Today > Settings. Haptics can be switched off there too.
- Lessons for the eight categories live in `www/apps/goals/learn/`, one file per category. Lesson ids are saved in your data, so only add new lessons at the end of a category's list, and never reorder or remove existing ones. `node scripts/check.mjs` checks this against `scripts/lesson-ids.json`; after adding lessons, run `node scripts/check.mjs --write-ids` and commit the updated file.
- Forge lives in `www/apps/forge/`: `data.js` (all protocol text: rituals, phases, messages), `prompt.js` (the master prompt for the brief), `core.js` (scoring, plan and reminder rules, no screen code), `ui.js` plus `v-today.js`, `v-reset.js`, `v-stats.js`, `v-setup.js` (screens) and `boot.js`. Its data key is `forge.v1`. The reminder rules are in `FG.plan` in `core.js`; the shift rules (which shift a day has, wake and bed times for each kind of day, free windows) sit above it and only read `futuregoals.v1`. `node scripts/check.mjs` also checks the hub bar, the reminder id block and the 120-character limit.
- App Lock: the web part is `www/apps/forge/lock.js` (rules, windows, what is sent to the phone; no screen code) and `v-lock.js` (screens and the link to the plugin `AppLock`). The native part is in `native/android/` (an accessibility service, a Capacitor plugin and their Android resources). The `android/` folder is generated fresh on every build and is not in git, so `scripts/add-android-lock.mjs` copies the native files in and patches the manifest and `MainActivity`; `node scripts/add-android-lock.mjs test` runs its self-test. The `.github/workflows/build-apk.yml` step is allowed to fail: you then get an APK without App Lock. `node scripts/check.mjs` checks the native files, that the web part only calls plugin methods that exist, the promise that App Lock reads nothing, the stricter-only rule and the workflow order.
- Battle lives in `www/apps/forge/`: `battle-data.js` (the verses, the seven sins, the words), `battle.js` (days clean, slips and undo, urges, marks, the reminder rules and the night-verse plan; no screen code) and `v-battle.js` (the Battle tab and the full-screen layers). Its data key is `forge.battle.v1`; only `battle.js` writes it. The stand-firm screen is shown by `FU.battle` (boot, hub refresh, visibility change) only when Forge's page has a box on screen, because the hub keeps Forge in a hidden frame. `node scripts/check.mjs` runs the Battle rules on a made-up clock and guards the key, the reminder ids and the words.
- Cash lives in `www/apps/cash/`: `core.js` (accounts, entries, money rules, the numbers for a month; no screen code), `ui.js` (amount box, sheets, undo bar, reminder), `entry.js` (the Add and Edit sheet), `views.js` (Month, Entries, Accounts, More) and `boot.js`. Its data key is `cash.v1`; only Cash writes it (Today only reads it, to know there is something to back up). The reminder id is 720001, in a block (720000 to 729999) that no other app may use. `node scripts/check.mjs` runs the money rules on a pretend clock, and checks the hub bar, the key, the reminder block and that Goals leaves it alone.
- Shared code lives in `www/shared/` (`ts.js` reads all data and computes the daily facts, `ts.css` holds the design tokens). `scripts/check.mjs` is the pre-build check; run `node scripts/check.mjs` on a computer to test before you push.
- Rename the app in `capacitor.config.json` (`appName`). Do not change `appId` after installing, or Android treats it as a different app.
- This is a debug-signed build for personal use, not a Play Store release.
