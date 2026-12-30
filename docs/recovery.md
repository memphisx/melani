# Backups and recovery

## Before an upgrade

Save open tabs. On desktop copy the project folder, including hidden files, assets, related Markdown and book.yaml. Save important branch text and reader notes as separate Markdown drafts. Export review packages for documents whose discussions you need. Copying the project alone does not include the local database.

In the browser or Android library use **Back up library**. The default archive contains saved documents, related note groups and quick notes. Choose **Include version history and annotations** for a version 4 backup containing saved file history, assistant annotations, review baselines and discussions, decisions, checkpoints, branches, reader notes, bookmarks, highlights and personal words. Detailed backups can expose deleted text. Store the unencrypted JSON privately. Keep PDFs and scans separately.

The archive excludes unsaved tabs, recovery drafts, credentials, preferences, shortcut bindings and command packs. Keep the original extension JSON.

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
