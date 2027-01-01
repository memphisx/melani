# Backups and recovery

## Before an upgrade

Save open tabs. On desktop copy the project folder, including hidden files, assets, related Markdown and book.yaml. Save important branch text and reader notes as separate Markdown drafts. Export review packages for documents whose discussions you need. Copying the project alone does not include the local database.

In the browser or Android library use **Back up library**. The default archive contains saved documents, related note groups and quick notes. Choose **Include version history and annotations** for a version 4 backup containing saved file history, assistant annotations, review baselines and discussions, decisions, checkpoints, branches, reader notes, bookmarks, highlights and personal words. Detailed backups can expose deleted text. Store the unencrypted JSON privately. Keep PDFs and scans separately.

The archive excludes unsaved tabs, recovery drafts, credentials, preferences, shortcut bindings and command packs. Keep the original extension JSON. Use **Workspace → Transfer** separately to save Studio entries, attachments and collection layouts. Automation rules and assistant settings stay in the local profile.

## Restore without overwriting

Choose **Restore backup** and inspect the preview. **Restore copies** creates fresh document IDs, including for duplicate names. Existing daily notes keep their date. Additional copies become ordinary notes. Personal words are combined and different page comments for the same file and page are retained together. Reopen the original, byte-identical PDF to see its annotations. Older archive versions 1–3 remain readable.

Restore validates the archive and checks history before inserting records. A storage error during insertion rolls back the transaction. Keep the archive, free space and retry. Do not clear site data as a first step.

## If something goes wrong

| Symptom | What to do |
| --- | --- |
| Crash or accidental restart | Open Recover drafts on desktop or the browser library. Save the recovered copy separately, then compare it with the saved version. |
| Another tab or application changed the file | Choose Save a copy, reopen the external version and use Workspace → Compare. |
| Low storage or recovery failure | Download Markdown immediately. Back up before pruning old versions. Check available storage and browser site permissions. |
| Review changed in another window | Copy any pending comment, reopen Review and inspect the latest discussion before retrying. |
| Offline download failed | Reconnect and retry. Serve the unchanged production files from HTTPS or localhost. Wait for Ready offline and close old windows before testing. |
| Reader annotations missing | Confirm the same browser profile, origin and source bytes. Renaming is safe but changing the PDF creates a separate identity. |
| Desktop save failed | Check folder permissions, free space, hard links and the destination filesystem. Preserve a separate copy on a local volume. |

Pruning automatic history does not remove reviews, reader annotations, library entries or recovery drafts. Test restoration before retiring the previous installation.

## Scheduled local copies

Under **Settings → Setup & reset → Local backups and preferences**, choose hourly, daily or weekly, or use **Back up now**. Scheduling is off by default. Melani checks when running and then every five minutes. At most seven unencrypted ZIP copies are retained in this profile. This is the same device and storage origin as the app. Download copies to independent storage.

Extract the ZIP to a new directory. Open or import individual Markdown files under `drafts/`. Browser and Android copies also include `library.json` when library data exists. Use **Restore backup** on that JSON file. The desktop profile ZIP captures open drafts only.

On desktop, open a project and select **Choose project backup folder**. Pick a destination outside the project. **Back up now** and the schedule also create separate dated directories there while this project is open. These unencrypted copies include regular files in hidden directories, including Git history and any secrets stored in the project. Index exclusions do not apply. Symbolic links and special files are skipped. By default external copies stay until you remove them. **External retention for this project** can keep the latest 3, 7 or 30 copies. After a successful backup, older marked copies for that project move to the trash. Legacy unmarked folders stay in place. On supported filesystems Melani can clone unchanged files from the preceding copy. Each directory remains independently readable.

Choose **Restore project copy** for a complete copy or **Restore selected items** to pick top-level files and folders. Select the dated folder containing `melani-backup.txt` and choose a destination. Melani restores the selected files under a new directory. Review unsaved work separately in `drafts.zip` if present. App history stored outside the project stays in the original profile.

The same settings page exports and imports a JSON file containing writing, appearance and document style preferences. Inspect settings after importing. Project permissions, credentials, assistant roles, shortcut bindings, canvases and backup schedules are excluded.

## Encrypted files

1. Open **F1 → Encrypted workspace** and choose **New workspace** or **Copy active document**. Use the plus control for additional Markdown documents.
2. Enter and confirm a password of at least 12 characters. Choose **Save encrypted copy** and keep the downloaded `.melani` file. Each save produces a new download. Keep earlier versions until the new one has reopened successfully.
3. Choose **Lock workspace** and confirm discarding any unsaved edits if prompted. To reopen, enter your password and choose **Unlock file**.

Use **Rich editing** to switch from Markdown to formatted text. Search across documents in the unlocked workspace and open a result to edit it. Save the encrypted file again after replacements. The private editor is separate from the assistant and ordinary recovery drafts.

Choose **Enable encrypted history** for local autosave and locking after five minutes of inactivity. Melani keeps up to 20 encrypted revisions per history in this profile. Choose **Local encrypted revision**, enter the password and select **Unlock revision** to recover one. **Delete local history** removes the local revisions for that history. Export a separate copy first. Without history, only manually exported files survive closing the workspace. There is no password reset.

The file limit is 64 MiB and 1,000 pages. Copying an existing document leaves the original, its history and backups in their original form. The main library, normal project folders and ordinary Office exports are outside the encrypted file.

The version 1 container uses Web Crypto with PBKDF2-SHA-256 (600,000 iterations, random 16-byte salt) and AES-256-GCM (random 12-byte IV). The password is never included in the exported file. The format has not had independent security review.

## Portable desktop profile

Close Melani. On a writable unpacked desktop installation, create an empty file named `melani.portable` beside the executable or AppImage. The next launch uses a separate `MelaniData` directory there. An explicit user data directory takes precedence. Removing the marker while Melani is closed returns to the normal profile. Avoid modifying signed app bundles.

Keep a separate copy of your projects. File paths can change between computers and saved API credentials may be tied to the original operating system account. Treat the portable directory as private. Use [project transfer](guide.md#studio-and-project-transfer) for sharing work with another person.
