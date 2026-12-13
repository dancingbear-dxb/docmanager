# DocManager: Build Plan

Companion to the project summary in `README.md`. This is the step-by-step plan for building the app.

**Principles**
- Plain HTML, CSS and JavaScript (ES modules). No framework, no build step, so any change is "edit a file, push, done".
- Every stage ends with something the user can open and use.
- Test with made-up data only. No real patient data ever goes into the repo, test files or screenshots.
- Each step lists what "done" looks like, so it can be checked off.

---

## 0. Repository layout

```
docmanager/
├── index.html              App shell (lock screen + main layout)
├── manifest.webmanifest    Makes Chrome offer "Install app"
├── sw.js                   Service worker: offline cache + self-update
├── icons/                  App icons (192, 512, maskable)
├── css/
│   ├── base.css            Layout, typography, text-size scale
│   ├── themes.css          Light, dark, high-contrast; priority colours
│   └── editor.css          Rich-text editor and toolbar
├── js/
│   ├── app.js              Start-up, routing between lock screen and main view
│   ├── crypto.js           Key derivation, wrap/unwrap, encrypt/decrypt
│   ├── store.js            IndexedDB access, save/load encrypted state
│   ├── model.js            Task data shape, defaults, schema version + migrations
│   ├── dates.js            Working-day maths, due-date defaults, formatting
│   ├── phone.js            UAE mobile formatting
│   ├── list.js             Left panel: list, filters, search, sort
│   ├── detail.js           Right panel: header, fields, action buttons
│   ├── editor.js           Rich-text editor, colours, shortcuts, copy plain/formatted
│   ├── alerts.js           Call-back and due reminders, notifications
│   ├── history.js          Completed tasks, archive, undo
│   ├── backup.js           Encrypted export/import, weekly reminder
│   ├── settings.js         Settings panel
│   ├── parse-patient.js    Stage 2: name/URN extraction (general rules, tuned from samples)
│   ├── reformat.js         Stage 2: results reformatter (general rules, tuned from samples)
│   ├── templates.js        Stage 2: email templates and the medical records request
│   ├── drive.js            Stage 2: Google Drive backup (encrypted file only)
│   ├── drive-ui.js         Stage 2: Drive settings, daily check, restore
│   ├── tools.js            Stage 2: dialogs for templates, reformat, paste, activity log, summary
│   └── shortcuts.js        Stage 2: keyboard shortcuts
├── tests/
│   ├── index.html          Opens in Chrome and runs all tests in the page
│   └── *.test.js           Unit tests for dates, phone, crypto, model, parsers
├── docs/
│   └── build-plan.md       This file
└── README.md               Project summary
```

Tests run in the browser (open `tests/index.html`), so nothing needs installing on any PC.

---

## 1. Data model (`model.js`)

One encrypted state object, saved as a whole:

```js
{
  schemaVersion: 1,
  settings: {
    textSize: 1.0,            // multiplier
    theme: "light",           // light | dark | contrast
    autoLockMinutes: 5,
    archiveAfterDays: 14,
    defaultDueTime: "17:00",
    defaultDueWorkingDays: 2,
    workingDays: [1,2,3,4,5], // Mon-Fri
    backupReminderDays: 7,
    lastBackupAt: null
  },
  tasks: [ Task ],
  templates: [ { id, name, subject, body } ],   // Stage 2
  undo: [ ... ]                                 // last N actions
}
```

`Task`:

```js
{
  id, createdAt, updatedAt,
  title,                    // optional
  patient: { name, urn, phone, email },   // all optional
  priority: "high" | "medium" | "low",    // default medium
  dueAt,                    // ISO date-time
  showFrom,                 // Stage 2 recalls: hidden until this date
  tags: [],                 // Stage 2
  notesHtml,                // rich-text content
  noAnswerCount: 0,
  callBackAt: null,
  completedAt: null,
  archivedAt: null,
  log: [ { at, action, detail } ]          // change log
}
```

Display title falls back in this order: title, then patient name + URN, then "Untitled task".

---

## 2. Encryption design (`crypto.js`)

- **Data key (DK):** random 256-bit AES-GCM key, made once at setup. Encrypts the state.
- **Password key (PK):** derived from the password with PBKDF2-SHA256, 600,000 iterations, random 16-byte salt.
- **Recovery key (RK):** derived the same way from a random recovery code, shown once at setup (format: `XXXX-XXXX-XXXX-XXXX-XXXX-XXXX`, Base32, no lookalike characters).
- DK is stored twice: wrapped by PK and wrapped by RK. Either unlocks.
- **Change password:** unwrap DK, re-wrap with the new PK. Data is not re-encrypted.
- **Save:** state → JSON → AES-GCM with a fresh 12-byte IV each time → IndexedDB.
- **Lock:** DK is dropped from memory on lock, on idle timeout and when the window closes.
- Password minimum 8 characters, with a strength hint.

Stored in IndexedDB (`docmanager` database, `vault` store):

```js
{ v: 1, salt, pwWrappedKey, rcSalt, rcWrappedKey, iv, ciphertext }
```

---

## 3. Stage 1: core (build first)

### Step 1. App shell and install
- `index.html`, `manifest.webmanifest`, icons, `sw.js`.
- GitHub Pages switched on for the repo.
- **Done when:** the Pages address opens in Chrome, Chrome offers "Install app", the installed app opens in its own window and still opens with the network off.

### Step 2. Encryption and lock screen
- `crypto.js`, `store.js`.
- First run: set password, show recovery code with "I've saved this somewhere safe" tick box before continuing.
- Later runs: password prompt. "Forgot password" link takes the recovery code and sets a new password.
- Auto-lock after the idle time; lock button in the header.
- **Tests:** encrypt/decrypt round trip; wrong password fails cleanly; recovery code unlocks; password change keeps data.
- **Done when:** data survives closing and reopening; DevTools shows only ciphertext in IndexedDB.

### Step 3. Layout and task list
- Two-panel layout; left panel resizable.
- Create, edit and delete tasks.
- Rows show display title, URN, due date/time, priority colour bar; overdue rows get a red edge.
- Sort: overdue first, then due soonest, then priority.
- **Done when:** tasks can be added and edited and the list stays in the right order.

### Step 4. Due dates (`dates.js`)
- Default due date: 2 working days ahead at 17:00, skipping Saturday and Sunday.
- Date-time picker, plus quick "Today 5 PM" and "Tomorrow 5 PM".
- **Tests:** Thursday → Monday; Friday → Tuesday; Saturday → Tuesday; Sunday → Tuesday.

### Step 5. Right panel header and phone format (`phone.js`)
- Name, URN, phone and email in large bold text at the top.
- UAE mobiles: `0501234567`, `+971501234567`, `00971 50 123 4567`, `971501234567` all show as `050 123 4567`.
- Anything else shows exactly as entered.
- Click on phone or email copies it, with a small "Copied" message.
- **Tests:** each input form above; landlines and international numbers untouched.

### Step 6. Rich-text notes (`editor.js`)
- Toolbar: 8 text colours, 4 highlight colours, bold, italic, underline, clear formatting.
- Shortcuts: Ctrl+B/I/U, Ctrl+1 to Ctrl+8 for colours.
- Pasting keeps plain text by default (stops odd fonts from the medical software); Ctrl+Shift+V keeps formatting.
- Saves automatically a moment after typing stops.
- **Done when:** colours survive save, lock and reopen.

### Step 7. Action buttons
- **Copy plain** and **Copy formatted** (formatted puts HTML and plain text on the clipboard).
- **No answer:** adds `[13 Dec 2026 11:42] Called, no answer.` and increments the counter.
- **Email sent / Email received:** timestamped lines.
- **Call back:** time picker (quick picks: +30 min, +1 h, +2 h, tomorrow 9 AM), adds `[time] Call back arranged for 14:30.`, sets an alert.
- **Done:** sets completedAt and logs it.
- Every action adds to the change log.
- **Done when:** each button adds the right line at the end of the notes and the log shows it.

### Step 8. Alerts (`alerts.js`)
- Ask for notification permission on first use.
- Windows notification at call-back time and at due time, with patient name or title. Clicking it opens that task.
- In-app banner as well, in case notifications are blocked.
- Missed alerts (app was closed) show on next open.
- **Done when:** a call-back set 2 minutes ahead fires with the app minimised.

### Step 9. History and archive (`history.js`)
- Completed tasks leave the list and appear in History, newest first, searchable.
- "Reopen" moves a task back to the list.
- Tasks archived 14 days after completion stay searchable in History under "Archived".
- **Done when:** completing a task moves it to History and reopening puts it back.

### Step 10. Backup (`backup.js`)
- **Export:** encrypted file `docmanager-backup-2026-12-13.dmbak` saved to a folder of the user's choice (same password).
- **Import:** restores from a backup after a clear warning.
- Weekly reminder banner until a backup is made.
- Automatic backup copy kept in IndexedDB before any migration.
- **Done when:** export, clear browser data, import gets everything back.

### Step 11. Settings and auto-update
- Settings: text size, auto-lock time, archive days, default due time, change password, export/import.
- Service worker checks for a new version on open; a small "Updated to version X" note appears after an update.
- Version number shown in settings.
- **Done when:** pushing a change to GitHub shows up in the installed app after a reopen, with no reinstall.

### Stage 1 release check
- Install on the work PC in Chrome.
- Create 5 made-up tasks, use every button, lock, reopen, export a backup.
- Then **one week of real use**, keeping a note of annoyances and wishes.

---

## 4. Review after one week
- What's slow, missing or annoying.
- Re-order Stage 2 by what matters most after real use.
- Collect the de-identified samples if not already sent.

---

## 5. Stage 2: extras (order set at the review)

| # | Feature | Notes | Needs |
|---|---|---|---|
| 1 | Patient paste parser | New task from pasted text block; extracts name and URN; shows what it found for a quick check before saving | De-identified sample |
| 2 | Results reformatter | Name, value, units, range, flag; abnormal results coloured; unknown lines kept as pasted | Raw + finished samples per result type |
| 3 | Email templates | Fill with name/email; open in mail app or copy; logs "Email sent"; editable | The user's preferred wording |
| 4 | No-answer counter suggestions | "Called 3 times" badge; suggests email or letter at 3 | — |
| 5 | Snooze | +1 day, +2 days, +1 week (working days) | — |
| 6 | Filters, search, duplicate warning | Overdue / Today / High / tag; search name, URN, notes; warn on existing open URN | — |
| 7 | Tags | Bloods, Imaging, Referral, Personal, plus custom | — |
| 8 | Recalls | Future task hidden until a set number of days before due | — |
| 9 | Start-of-day summary | "4 overdue, 6 due today, 2 call-backs" on first open each day | — |
| 10 | High-contrast and dark modes | Larger, bolder text and stronger colours | — |
| 11 | Keyboard shortcuts | Ctrl+N new, Ctrl+D done, Ctrl+F search, ? shows the list | — |
| 12 | Undo and change log view | Undo last action; log tab on each task | — |

Parser and reformatter rules are tested against the supplied samples, which are kept out of the repo unless fully made up.

---

## 6. Risks and how they're handled

| Risk | Handling |
|---|---|
| IT resets the Chrome profile and wipes app data | Weekly encrypted backup reminder; import restores everything |
| Forgotten password | Recovery code stored on a home server |
| Alerts missed when the app is closed | Missed alerts shown on next open; reminder to keep the app minimised, not closed |
| Chrome blocks notifications | In-app banner as a fallback |
| A work PC policy blocks installing apps | The app still runs as a normal Chrome tab from the same address |
| An update breaks something | Backup taken before migrations; previous version can be restored from GitHub |
| GitHub Pages on a private repo needs GitHub Pro | Decide public or private before Step 1; repo holds code only |

---

## 7. Open items for the user
1. Create the empty `docmanager` repo under dancingbear-dxb.
2. Decide public (free Pages) or private (GitHub Pro).
3. Send de-identified samples: the patient text block, and raw + finished results for each type.
4. Wording for the email templates (Stage 2).
