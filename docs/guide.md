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

## Write and reuse passages

Open **Writing tools** for Focus and Typewriter modes. Save a document as `Interview.template.md`. In **Workspace → Templates**, choose **Insert** beside the template to add its Markdown at the current cursor. The inserted copy can be edited independently. **Document** and **Note** still start separate drafts.

In **Settings → Editing**, turn on custom document style to choose type, leading, spacing, margins, a header, a footer and page numbers. The rich editor shows running text and page numbers in page layout. Large indivisible blocks can extend a page, so breaks may differ from print. Running text also appears in DOCX and ODT. Print and PDF output depend on support for CSS page margins. Check long headers and small margins in print preview.

**Writing tools → Grammar** uses a separately installed LanguageTool server at `http://127.0.0.1:8081/v2/check`. Choose **Check grammar** to send the full Markdown draft, including front matter and code, to that address. No check runs while typing. Review the passage and choose a replacement or Skip. Edits invalidate outstanding results. The limit is 50,000 characters and the first 100 matches. Browser permissions and server origin settings may prevent a connection.

## Build a project dashboard

1. Open **Workspace → Collections** and set filters. Enter a collection name before laying out a canvas.
2. Choose **Table** to compare properties. Choose columns and a sort field, then save. Open a document to edit its properties.
3. Choose **Dashboard** to see progress, outstanding deadlines and counts for saved collections. Set different filters for each dashboard.
4. Choose **Canvas** and add matching documents or image thumbnails. Drag a card or use arrow keys on its handle. Select a card, choose **Connect**, then select another card to toggle a line. Wiki links are also shown. Moving or removing a card leaves files unchanged.
5. Save or update the collection to remember the view. Canvas coordinates, image thumbnails and additional lines stay in local settings under the collection name. Drag empty space to pan and use the zoom controls to change scale. Give cards the same **Group** name to move them together. Clear the name to detach a card. Use **Export canvas** to transfer a layout and **Import canvas** to replace the current one. Only unique document names reconnect. The JSON includes thumbnails. Keep the documents separately. Markdown and library backups omit the layout.

**Workspace → Tasks** offers optional daily reminders inside the running app. Enabling reminders reads the current workspace and checks scheduled and overdue tasks on opening and at the next local day. Board and Calendar support daily, weekly and monthly repetition. For example, mark `- [ ] @repeat(weekly) @due(2027-01-04) Send draft` Done in either planner to move its due date one week forward. Direct Markdown checkbox edits simply change the checkbox.

## Present and record

Use **Slide design → Master design** to choose text, background and accent colours. Apply them to this slide or copy its colours and layout across the deck. Save a named design for reuse on this device. The resulting style markers stay in the Markdown. A master is applied as a copy, so changing a saved design later leaves existing slides alone.

Use **Chart editor** to insert or change up to eight bars or flow steps. For bars enter one label and nonnegative number per line, for example `January: 42`. Melani stores the rows in a Markdown fence. PowerPoint receives a picture with the data for Melani to reimport.

Choose **Fade** or **Rise** for live transitions. **Object animation** brings in slide elements in sequence. Use Slide design to store playback choices and embedded local audio on individual slides. Embedding increases the size of the Markdown file. In Present mode, browsers with WebM recording support offer **Record slides**. Advance the slides, then choose **Save recording**. Recording captures the slide stage at 1280 × 720 and omits desktop windows and speaker notes. For narration, enable **Include microphone when recording** in Slide design, choose **Record with microphone** and grant audio access. Embedded audio is mixed into the recording even when the microphone is off. Record short sessions since the video stays in memory until download. Transitions and object animations apply during playback in Melani and recording. They are not embedded in PPTX.

## Import from OneDrive

Use the built web app on HTTPS or localhost. For a deployment you operate, register a single-page application in Microsoft Entra with the redirect URL displayed in **F1 → Import from OneDrive**. The URL ends in `/onedrive.html`. Allow the intended Microsoft account types and delegated Microsoft Graph **Files.Read**. Use the public application ID. There is no client secret in Melani.

Paste the application ID, select **Sign in to Microsoft**, review consent and browse your drive. Choose a Markdown, text, DOCX, ODT or PPTX file up to 32 MiB. Office files open in the existing conversion preview. Edits stay in local copies. Closing the panel drops the in-memory connection, but your Microsoft browser sign-in may persist. This feature requires network access. Desktop and Android users can import files from their operating system's OneDrive folder or picker.

## Worksheets and letters

Open **F1 → Worksheet** and import a CSV or start with the first Markdown table in a draft. Try a header row of `Name`, `Quantity`, `Price` and `Total`, then enter `=B2*C2` in D2. For a column of totals, try `=SUM(D2:D10)` in D11. Range functions also include `AVERAGE`, `MIN`, `MAX` and `COUNT`. Worksheets support 1,000 rows, 26 columns and 16,000 characters per cell. Save the sheet as JSON to preserve formulas, widths and merged cells. Merge only into empty cells to the right. HTML keeps the layout. CSV and Markdown contain calculated values in a rectangular grid.

Write a draft such as `Hello {{Name}}, your total is {{Total}}.` and choose **Mail merge** in the worksheet. Review the results before creating a combined draft with page breaks or downloading the letters. Keep the template and sheet separately for future runs.

## Print layouts

In **Workspace → Book → Publication settings**, choose Paperback, Submission manuscript or Large print. Adjust paper, margins, typography, page numbers and running text. Check the print preview on your intended device. Page numbering and running text depend on the selected export format and print engine.

Use **Download print layout** to share the paper and typography settings in `layout.yaml`. **Load print layout** applies them to another project. Running text, author, title, index terms and chapter choices stay with each book. Save `book.yaml` to retain the complete configuration.

## Book indexes and chapter references

In **Workspace → Book → Publication settings**, enter one index term or phrase per line. Use **Combined preview** to check the alphabetical index. Each number identifies an included chapter in the current reading order. Reordering or excluding chapters updates the locators automatically. Matching ignores case, code samples and front matter. The word goal excludes the generated index.

For example, enter `Harbour` and `New York` on separate lines. The phrase can span bold or italic text. If you have already marked specific mentions with `{{index:Ship}}`, those mentions join the same book index. Leave the term list empty to retain the original heading-based index for manually marked terms.

Use **Chapter reference label** to change the wording of numbered wiki links, for example to *Kapitel*. Check **Unresolved chapter links** for omitted chapters or missing destinations. These links stay visible as typed so you can correct them before publication. Save `book.yaml` to keep the labels and term list. Your Markdown files stay unchanged.

## Publication sections

Under **Writing tools → Publication sections**, select a heading, choose orientation and columns, enter running text and apply the section. Keep the generated Markdown comment immediately before the heading. Page view honours explicit page breaks and running text. HTML, DOCX and ODT exports carry section settings. Check the exported layout for column flow, landscape width and long blocks. Print and PDF pagination depend on the print engine.

Include `{{figure:map}}` or `{{table:sales}}` in a caption and use `{{ref:map}}` or `{{ref:sales}}` in the body. Give each caption a unique identifier. Mark `{{index:Island}}` to list the headings containing that entry in the exported index. Import BibTeX or RIS in the citation tools to reuse a bibliography offline.

## Project workflows

- **Workspace → Templates** manages personal templates. Download a project kit and extract it into a new folder to reuse a set of starting drafts.
- **Writing tools → Writing session** runs a timed session. On Android the editing controls also let you dismiss the keyboard and move between open drafts.
- In Collections, use dotted property paths for nested fields. Try a calculation such as `{price} * {quantity}` and group the results by a shared property. Canvas supports freehand strokes, shapes and connections. Use Tasks for the timeline and recurring notes.
- **Workspace → Compare → Local Git** uses the tracked document on the left. Save changes before committing. The commit includes that file alone. Resolve staged changes to that file separately. Switch branches only with a clean working tree. Review the desktop confirmation before proceeding.
- In **PDF and scan reader**, use **Annotated PDF** to share page comments in a separate PDF. Check their placement in a reader that displays PDF annotations. Keep your original PDF and library backup.

## Studio and project transfer

Open **Workspace → Home** to see writing progress, upcoming tasks and favourites. Search for a phrase in drafts, research and extracted attachment text. For a book, start in **Studio** with one source, quotation, character or location per entry. Use relationships to name connections, arrange scenes by dragging and compile the scene order into a draft. Keep the original alongside a translation for comparison. Import bibliography records from BibTeX, RIS or Zotero JSON. Local Zotero import needs a reachable local API and reads up to 100 top-level entries.

Under **Studio → Research**, open **Bibliography preview**. By default it includes every source matching the search. Select entries under **Sources to include** to keep a shortlist as you search. Clear the selection to return to all matches. Choose **New draft** to create a separate Markdown bibliography. This leaves the manuscript untouched.

To quote a source, choose **Quotation** under **Entry type**. Use the book icon beside the source field to search saved titles and references, or type a credit. Add a page or section if needed. **Insert** adds the quotation after the current block in Document view or after the current line in Source view. The editable credit is a copy, so renaming a source later leaves earlier quotations unchanged. Private source notes stay out of the credit.

Under **Studio → Style guide**, save a phrase to avoid and its preferred wording. Expand **Check project wording** to review matching drafts and line numbers. Select a document to open it. The report skips front matter and code samples.

Choose **Preview changes** on a saved style rule to open **Replace** with **Prose only** checked. Review the highlighted suggestions, deselect unwanted changes, then choose **Apply to drafts**. Use **Undo replacements** to reverse the group before finishing review. Quick notes have a separate search scope. A report may contain more matches than the preview because the preview skips unchanged matches, text crossing formatting boundaries and spans containing decoded escapes or entities.

Use a variable for a recurring value and a block for reusable prose. Insert `{{var:city}}` or `{{block:credits}}` using the entry's name. Check the exported text. Code samples stay literal. Publication settings can include embedded text and flag missing or cyclic references. Print typography options such as hyphenation and widow control depend on the renderer and installed fonts.

Under **Transfer**, choose documents and download the project ZIP. The archive also includes the workspace's Studio entries, attachments, saved searches, book settings and collection layouts, even for a partial selection. **Check for private content before sharing.** Add extra files explicitly to restore them as Studio attachments. Files retain their names, but the archive does not recreate their original directory tree. Version history, review discussions and annotations require the optional checkbox. They can reveal deleted passages. The ZIP is unencrypted and excludes credentials. Back up the originals separately. Import into a new project or library and check links and attachments.

Transfer also accepts Obsidian and Notion exports as ZIP files, Evernote ENEX and zipped Scrivener projects. Inspect the preview first. Conversion focuses on text and titles. Keep original files for layout, embedded assets, rich formatting and application-specific data.

## Planning and reviewing

In Tasks, assign task IDs before choosing parents and dependencies. Set scheduled and due dates, mark milestones and adjust dates on the timeline. The critical path uses scheduled durations along the dependency chain. Hidden completed tasks still count when checking dependencies. Collection calculations can combine numeric properties and linked records, for example `SUM(project -> hours)*{rate}`.

For multiple reviewers, send copies from one starting revision. In **Review → Exchange** select the returned files with **Combine tracked review packages**. A common baseline is required. Inspect the resulting draft and resolve conflicting passages before publishing. Open individual packages separately to review discussions.

For workbooks, import XLSX or ODS, choose a sheet, filter and sort rows, then preview a line or bar chart. Export a new workbook and verify formulas before relying on the result. Enter and Shift+Enter move down and up through visible rows. Arrow keys up and down also move between rows. Absolute and mixed references such as `$A$1` and `A$2` work with nested expressions like `=ROUND(SUM($A$1,B2,ABS(-1.25)),1)`. XLSX export retains source number formats and unchanged text and boolean cell types. Advanced workbook formatting, macros and unsupported formulas may be lost. In the reader, drag on a PDF page to mark text areas or draw in ink. Download an annotated copy. Live presentations support local MP4 and WebM video. PowerPoint export embeds one local video per slide. Reimport supports MP4 and WebM up to 16 MiB each, within the Office import limits. Playback depends on the viewer and codec. During recording, play the video in the presenter preview to capture its frames. Video sound requires browser support for media element stream capture.

## Capture and share

Press **F1 → Capture and share**. Download the dictation model once before recording or opening a short audio file (up to five minutes). Review the transcript and save a note or new draft. For reading, load a draft and select an installed local voice. Microphone access needs permission and a supported secure context. Handwriting can be saved as a PNG or embedded in Markdown. Android also supports a home screen quick note widget and camera capture in the reader.

For **Local transfer**, place both devices on a trusted network. The sender creates an offer. Pass the code privately to the recipient, who selects **Answer offer** and returns the answer code. The sender chooses **Accept answer**, selects a file up to 16 MiB and sends it. The recipient checks the name and downloads it. Keep both windows open. Codes include connection information. No relay is used, so networks that isolate devices can prevent a connection.
