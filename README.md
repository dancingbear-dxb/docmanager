# DocManager

A personal task tracker for a family physician, built around test-results follow-up but equally happy holding "grab milk on the way home".
Runs as an installed Chrome app on a locked-down Windows work PC: no installer, no admin rights.

> **No patient data ever goes in this repository.** The repo holds only the app's code. All task and patient data lives encrypted on the work PC.

---

## Using and updating it

- **Open:** the GitHub Pages address for this repo (for example `https://dancingbear-dxb.github.io/docmanager/`) in Chrome, then click the **Install** icon at the right of the address bar (or Chrome menu > Cast, save and share > Install DocManager).
- **Tests:** open `tests/index.html` from the same address (`.../docmanager/tests/`). They use made-up data and never touch the app's saved data. `node tests/run-node.mjs` runs the same tests without a browser (editor tests are skipped there).
- **Publishing a change:** edit, bump `VERSION` in both `sw.js` and `js/version.js` (a test checks they match), push. The installed app picks it up the next time it opens or locks.
- It must be served over https (or localhost). Opening `index.html` straight from a folder doesn't work, because Chrome blocks the app's modules on `file://` pages.

---

## 1. Goals and constraints

- **No install, no admin.** Must run on a work PC without administrator rights.
- **Runs in Chrome as an installed app** (Chrome's "Install app"), alongside the user's WhatsApp and Claude apps. Edge is reserved for the clinic's medical software.
- **Data stays on the work PC.** Nothing is sent to any server. The app never contacts the user's home server.
- **Password protected and encrypted.**
- **Easy to change.** Updates are published to GitHub Pages and the app updates itself on next open. No reinstall, no setup.
- **Readable.** The user's eyesight isn't brilliant: large key details, adjustable text size, high-contrast mode.
- **No AI at runtime.** All parsing and reformatting is rule-based, fast and offline.

## 2. Architecture

| Part | Choice |
|---|---|
| App type | Progressive Web App (single-page HTML/CSS/JS, no build step needed) |
| Hosting (code only) | GitHub Pages on this repo |
| Install | Chrome > Install app, once |
| Offline / updates | Service worker caches the app; checks for a new version on open and updates itself |
| Storage | IndexedDB in Chrome on the work PC (encrypted blobs only) |
| Encryption | Web Crypto: PBKDF2-SHA256 (600,000 iterations, random salt) derives a key from the password; data encrypted with AES-256-GCM |
| Notifications | Web Notifications API (Windows toasts) while the app window is open, minimised is fine |
| Data migrations | Versioned schema; the app takes a backup before migrating and converts data automatically |

Note: GitHub Pages on a private repo needs a paid GitHub plan. On a free plan the repo must be public to serve Pages. The code holds no data, so public is safe, but this is the user's call.

## 3. Security

- Password asked on open. Data is unreadable without it.
- Auto-lock after a few idle minutes (configurable).
- **Recovery code:** on first setup the app generates a one-off recovery code (a second wrapped copy of the data key). The user stores it in a text file on their home server. The app never connects to it.
- A random data key is wrapped by the password key and by the recovery key, so either can unlock; changing the password re-wraps the key without re-encrypting everything.
- Forgetting both the password and the recovery code means the data cannot be recovered. This is stated clearly in setup.
- **Encrypted backup export** to a user-chosen folder, plus a **weekly backup reminder** (browser data can be wiped if IT resets the Chrome profile).

## 4. Layout

### Left panel: task list
- Every entry is a **task**. Patient details are optional, so personal and clinical tasks share one list.
- Each row shows the patient name and URN (if any) or the task title, priority colour and due date/time.
- **Priority colours:** High = red, Medium = amber, Low = green.
- **Overdue** tasks get a red edge.
- Completed tasks disappear from the list (see History).
- **Filters:** Overdue, Due today, High priority, by tag.
- **Search** by name, URN, or text.
- **Tags:** short labels like Bloods, Imaging, Referral, Personal.

### Right panel: selected task
**Header, in large bold text (readability):**
- Patient name, URN, phone, email.
- **UAE mobiles** formatted as `05x xxx xxxx`. Numbers given as `+971 5x…`, `00971 5x…` or `9715x…` are converted to that format.
- **International numbers** shown exactly as pasted.
- Clicking the phone or email copies it.

**Details:** priority, due date and time, tags, linked info.

**Notes area: rich text editor**
- Large free-text area for pasted results and notes.
- Text colour palette (~8: red, orange, amber, green, blue, purple, grey, black).
- Highlighter background colours.
- Bold, italic, underline.
- Keyboard shortcuts for favourite colours (e.g. Ctrl+1 = red).

**Action buttons (bottom of right panel)**
| Button | Action |
|---|---|
| Copy plain | Selects all notes and copies as plain text (for the medical software) |
| Copy formatted | Copies with colours and formatting kept |
| No answer | Adds a line: patient called at [time], no answer. Increments the no-answer counter |
| Email sent | Adds a timestamped "email sent" line |
| Email received | Adds a timestamped "email received from patient" line |
| Call back | Asks for a time, adds a line with it, and sets an alert that fires at that time |
| Done | Marks complete and records the completion time |
| Snooze | +1 day, +2 days, +1 week on the due date |
| Reformat results | Reformats pasted raw results text (see section 6) |
| Email template | Fills a ready-made email (see section 7) |

## 5. Tasks

- **Fields (none mandatory):** title, patient name, URN, phone, email, priority, due date and time, tags, notes.
- **Default due date:** 2 working days ahead (Mon–Fri) at 5 PM.
- **Creating a patient task:** paste a raw text block copied from the medical software. Rule-based parsing extracts **name** and **URN** (common format, no AI). Phone and email are pasted into their own fields. *Parsing rules to be written once the user supplies a de-identified sample.*
- **Duplicate warning** if the URN already exists on an open task.
- **Recalls:** future-dated tasks (e.g. "Repeat HbA1c in 3 months") stay hidden until close to due.
- **No-answer counter:** shows e.g. "Called 3 times" and suggests a next step (email or letter).
- **Completion:** Done records the time; task moves to History.
- **History:** completed tasks are searchable there. They are archived 14 days after completion (configurable, user asked for 2–3 weeks).
- **Undo** an accidental Done or delete.
- **Change log:** every task keeps a timestamped record of changes.

## 6. Results reformatter (rule-based)

- Paste raw **de-identified** results text; the app reformats it into the user's preferred layout instantly, offline.
- Extracts test name, value, units, reference range, High/Low flag.
- **Abnormal results colour-flagged** (user loved this, keep it).
- Lines the rules don't recognise are kept **exactly as pasted**, never guessed.
- Replaces the current slower step of reformatting with OpenEvidence.
- *Rules to be written from samples the user will supply: for each result type (bloods, urine, imaging…) a raw paste plus the finished format they like.*

## 7. Email templates

- One click fills a template ("Your results are normal", "Please book a review", etc.) with the patient's name and email.
- Opens in the default mail app (mailto) or copies to clipboard.
- Logs "Email sent" automatically.
- Templates editable in settings.

## 8. Alerts and start of day

- Call-back and task-due reminders as Windows notifications while the app is open.
- **Start-of-day summary** on open: e.g. "4 overdue, 6 due today, 2 call-backs".

## 9. Accessibility and comfort

- App-wide text size setting.
- High-contrast and dark modes.
- Keyboard shortcuts: Ctrl+N new task, Ctrl+D done, Ctrl+F search, plus colour shortcuts.

## 10. Build plan

**Stage 1 (core):** task list, right panel with large header and phone formatting, rich text notes, action buttons (copy x2, no answer, email sent/received, call back, done), priorities and colours, due dates with default, alerts, encryption with password and recovery code, auto-lock, encrypted export and backup reminder, History with archive, auto-update.

**Review after 1 week of use.**

**Stage 2 (extras):** name/URN paste parser and results reformatter (once samples arrive), email templates, no-answer counter suggestions, snooze, filters/search/duplicate warning, tags, recalls, start-of-day summary, high-contrast/dark mode, keyboard shortcuts, undo and change log.

## 11. Waiting on the user

1. De-identified sample of the text block used to create a patient task (for name/URN parsing).
2. For each result type: raw de-identified paste + the finished format they want.
3. Decision on repo visibility for GitHub Pages (public on free plan, or private with GitHub Pro).

## 12. Out of scope

- Any server or cloud storage of task or patient data.
- AI at runtime.
- Connection to the medical software or the user's home server.
