# Melani user guide

[Shortcuts](shortcuts.md) · [Recovery](recovery.md) · [Assistants](assistants.md) · [Formats](compatibility.md)

## Start a writing project

On desktop choose **Open folder** to work directly with a project. In the browser and on Android, import files and save each document to the local library. Imports there are independent copies. Download Markdown when you need a portable file.

Use **New file**, type a heading, and save. Switch between Document, Source and Side by side with the view menu in the title bar. Use Page layout for a paper preview or Full width for a continuous editor. Open Writing tools and pin the outline to navigate and move sections. The top bar folds less frequent actions into **More**. On narrow screens look in the bottom toolbar.

## Gather sources

- Save `Arrival.md` and `Arrival.research.md` together. Open Related notes to work on the research beside the chapter. Check the proposed parent when filenames overlap.
- Use Notes for quick capture. Use Workspace to follow links, filter collections and organise tasks. Link a section with `[[Arrival#Harbour]]`.
- Use **F1 → PDF and scan reader** to load a local PDF or scan. Choose English or Greek for OCR. For a PDF, **Recognise unedited pages** processes one page at a time and selects successful results. Choose **Stop after page** to finish the current page. Manual corrections remain intact during the batch.
- Select text in **Page text** and choose **Highlight selection**. Write a comment beneath the highlighted quotation. It lives in the reader alongside the page note. Use the bookmark icon to mark the page and the page list to return. Export notes with **All notes as Markdown** and save the resulting draft. The original file is unchanged.

## Revise and review

Use Writing tools to adjust typography, check English and Greek spelling, and insert footnotes or citations. Automatic spelling chooses a dictionary per word using its script. Greek checking uses dictionary entries and suggests accent corrections. Switch to a single language to ignore the other script.

Use **Workspace → Compare** to name a checkpoint before rewriting. A branch has its own editable text. Save it before switching away. Choose a common ancestor to merge, resolve conflicting lines, then open the result as a new draft. The two inputs remain separate.

Open **Review** before editing and turn on tracking. Accept changes to update the baseline or reject changes to edit the working draft. Enter a reviewer name before commenting or deciding. Names and device times are self-reported. Review activity records decisions and line numbers at decision time. Pending differences are computed from the accepted text, so they do not establish who typed each character.

Use **Exchange** to send a review JSON file. Review its contents for sensitive material. Recipients open it as a new draft and should save it before closing. Word exports do not transfer the discussion.

## Publish

Open **Workspace → Book**. Choose chapters, order them, set a title and styles, and inspect the combined preview. Save the manifest before switching tabs. Keep research unselected. Compile to Word, ODT, EPUB or PDF. For one document use Export directly. Check rendered formulas, diagrams and page breaks before distributing. See the [format matrix](compatibility.md).

For a talk, choose Presentation. Use a separate line containing three hyphens between slides. Use the notes field for private cues and check the speaker-note option when exporting PowerPoint.

## Personalise the editor

Use the command palette to assign shortcuts or install a [command pack](extensions.md). On desktop **Settings → Setup & reset** shows the installed version. **Check now** queries GitHub for the latest stable release. The startup check is optional. Download the right platform and architecture from the release page and verify the published checksum before installation.
