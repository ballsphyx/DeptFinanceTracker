# Contributions

An Android app for a department treasurer. It records the contributions that class reps turn over, marks who paid for each event, and tracks spending against each event's budget. Everything stays on the phone. There is no account, no server, and no internet needed.

## What it does

**Collecting**
- **Record remittance** (Home → Record remittance): pick the event and the section, tick the students on the rep's list, enter the amount you received, and take a photo of the handwritten list. If the amount doesn't match, the app asks for a note so you remember what you agreed with the rep. A section can remit as many times as it needs to for the same event.
- **Payment** (Home → Payment): a student who pays you directly, or who pays the adviser. Money held by the adviser shows separately until you record the adviser turning it over (Money → Adviser).
- **Exemptions**: open a student's page and mark them exempt from an event with a reason.
- Mistakes are never deleted. You void a record and give a reason, or remove one student from a remittance (long-press the name). The students go back to unpaid, and the change is kept in the history.

**Spending and funds**
- Each event has its own fund, plus a **General** fund for needs that aren't tied to an event (with an opening balance carried over from the last semester).
- Expenses can carry receipt photos. If an event's fund is short, the expense screen lets you borrow the shortfall from another fund. You can also record loans between funds by hand (Money → Funds). Money still owed is shown until it's repaid.
- An event's budget is compared with what was actually spent.

**Reports and sharing**
- Unpaid students per class: on an event, tap **Share unpaid** (whole event) or open a section and share that class only. This sends a plain-text list you can paste into Messenger or a group chat for the rep.
- Totals: overall, per event, and how much each rep has turned over (More → Reports).
- **Export to Excel**: one sheet per year level, with names in the first column and PAID/EXEMPT under each event, like your current file. There are also a Summary sheet and full Collections and Expenses ledgers.
- **History of changes**: everything that was recorded, edited, or voided, with the time it happened.

**Semesters**
- One semester is open at a time. Starting a new one archives the old one (still viewable, read-only) and carries over the remaining balance.
- Each semester you import the student list again from Excel (More → Add students from Excel).

## Importing your Excel list

The importer reads `.xlsx`, `.xls`, and `.csv` files. It works best with the layout you already use:

- **One sheet per year level.** The year is guessed from the sheet name (for example "1st Year" or "Year 2"), and you can correct it.
- **Names in the first column.** The importer also recognizes separate Last/First/Middle name columns.
- **Optional columns:** Section, Student ID, and Status (active/dropped). If there's no section column, you can type one section name for the whole sheet. A bare "A" becomes "1-A" for year 1.
- **Event columns** after the names. These are optional. Any non-empty mark (✓, paid, the amount, and so on) counts as paid, and "exempt" counts as exempt. Past payments come in as "Imported" records, so the totals stay right.

Before anything is saved, the app shows what it found: sections, students, possible duplicate names, and any rows it skipped.

## Backups

**More → Backup and restore** creates a single `.zip` with all records and photos. Save it to Google Drive or send it to yourself. The Home screen reminds you if it has been more than a week since your last backup. To move to a new phone, install the app there and restore the zip.

## Getting the app onto your phone (Expo cloud build)

You need a free Expo account (https://expo.dev/signup) and Node.js 20 or later on your computer.

1. In this folder, install dependencies:
   ```bash
   npm install
   ```
2. Log in to Expo (you type your own password):
   ```bash
   npx eas-cli@latest login
   ```
3. Link the project to your account. This is only needed the first time, and it adds a project ID to `app.json`:
   ```bash
   npx eas-cli@latest init
   ```
4. Build the installable APK in Expo's cloud. This takes about 10–20 minutes:
   ```bash
   npx eas-cli@latest build -p android --profile preview
   ```
5. When it finishes, open the link it prints (or scan the QR code) on your phone, download the APK, and install it. Android will ask you to allow installs from your browser or file manager the first time.

To update the app later, run step 4 again and install the new APK over the old one. Your data stays.

## For development

```bash
npm start            # dev server (needs a development build or emulator)
npm test             # unit tests for the money, import and export logic
npm run typecheck
npm run lint
```

Code layout:

- `src/core/`: all business rules (payments, funds, loans, reports, import/export, backup) as plain TypeScript over SQLite. These are tested in `src/core/__tests__` against Node's built-in SQLite.
- `src/db/`: the schema and migrations.
- `src/app/`: screens (Expo Router; the file path is the route).
- `src/ui/`: shared components, form fields, dialogs, and the theme (light and dark).
- `src/platform/`: camera, photo storage, file picking, and sharing.

Money is stored as whole centavos. The amount students owe for an event is fixed per event, and changing it after payments exist requires a reason, which is logged.
