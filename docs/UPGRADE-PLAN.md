# TS upgrade plan: Total Self-Development System

Primary goal of the upgrade: admission to the NUS MBA, preferably with a full scholarship. Every phase must be functional and tested before the next one starts. Nothing ships as a placeholder.

## Rules for every phase
- Keep the app id (`com.triyani.commandhub`), the signing key and the storage origin (`https://localhost`). Existing data must load unchanged.
- Existing storage keys keep their names and shapes. New data gets new keys. Anything high-volume (question attempts, essay drafts, attachments) goes to IndexedDB, not localStorage, because all apps share about 5 MB there.
- Saving goes through `TS.wr`, deleting through `TS.erase`. `scripts/check.mjs` fails the build if anything else writes storage.
- Personal modules (Battle, Cash) never leave the phone: not in an AI request, not in a shared brief.
- Facts about universities and scholarships are never invented. Each is stored with its official source link and a "last verified" date, and shown as "verify" when unknown.
- Original practice questions are labelled "TS original, not official". Official GMAT, GRE and IELTS materials are linked, never copied.

## Roadmap
| Phase | Scope | Status |
|---|---|---|
| 1 | Persistence: one storage door, copies, loss detection, restore with write lock, backup v2, pinned origin, lock file | **Done in 2.8** (device checklist below still to run) |
| 2 | 5-slot navigation, Command Center (XP, ranks, streak), NUS admission tracker, scholarship tracker | Next |
| 3 | Exam engine and GMAT Focus (Quant first), diagnostic, timed sections, mocks, analytics | |
| 4 | IELTS Academic: vocabulary, essays with revisions, band tracking | |
| 5 | Career tracker and CV-bullet generator (only from fields you entered) | |
| 6 | Finance and business categories mapped onto the existing Learn engine | |
| 7 | GRE and Executive Assessment content, only for the exam you commit to | Gated on your exam choice |
| 8 | Fitness hookup to XP and a PR audit | |
| 9 | AI tutor (client, proxy code, deploy guide) | Needs your provider account and budget |

## Tri-Wheel (a side track, version 2.9)
| Step | Scope | Status |
|---|---|---|
| 1 | `TS_PILLARS` engine in `shared/ts.js`, Gothic Neon theme in `shared/tw.css`, tests, guards, `docs/PILLARS.md` | **Done in 2.9** (inert: nothing calls it yet) |
| 2 | The wheel, the central emblem, the 21 line-art icons and the trait bottom sheet in the hub | Next |
| 3 | Wire Goals, Berserker, Forge and App Lock, Trading, Cash and Today to `recordEvent` | |
| 4 | The Sins as Forge bosses in `battle-data.js` and `v-stats.js` | |

## Phase 1 device checklist (about 10 minutes, on the phone)
Do 1 before installing 2.8. Do the rest after.

1. **Export a backup** from Today and keep the file off the phone (Drive or email). If an install over your current version is refused ("App not installed"), your current build was signed with a different key. Uninstall once, install 2.8, then **Restore** the backup.
2. Install 2.8 over the old version. Open Today. Everything you had is still there.
3. Scroll to **Data safety**. Within about 10 seconds it should say "Last copy just now" and show a storage percentage. If it says "No copy yet" after a minute, tell me: the file plugin may not work on your phone and TS is using its fallback.
4. Add a small test item in Cash. Tap **Make a copy now**, then **Restore from a copy** and check a new copy appears with a size in KB.
5. **Kill test.** Add another Cash item, switch to the home screen, swipe TS away from recents, reopen. The item must be there.
6. **Full-storage bar.** Skip this one unless you want to test it; it needs a nearly full phone.
7. **Restore test.** Change a Cash item, then Restore from the copy made in step 4. TS reloads and the change is gone. Open **Restore from a copy**: a copy marked "kept: before a restore" now exists. Restore it, and your change is back.
8. **Erase test (Cash only).** Cash > Reset. Open Data safety: older copies are gone and a fresh one exists.
9. **Backup v2.** Export a backup again. In a Trading trade, add a screenshot first if you use them. Restore that file once and check the screenshot is still there.
10. Reinstall-over test: install the same APK again over itself. Data stays.

Report any step that does not behave as written, with what you saw on screen.
