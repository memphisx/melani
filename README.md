<picture>
  <source media="(prefers-color-scheme: dark)" srcset="src/assets/aegean-night.webp">
  <img src="src/assets/aegean-day.webp" alt="A fountain pen draws the waves of the Aegean Sea beneath a sailboat.">
</picture>

# Melani

[User guide](docs/guide.md) · [Shortcuts](docs/shortcuts.md) · [Assistants](docs/assistants.md) · [Recovery](docs/recovery.md) · [Contributing](CONTRIBUTING.md)

**Write with clarity.**

Melani is a local-first writing app for desktop, browser and Android. Keep a journal, organise research beside a draft, compile a book or present a slide deck. Markdown is the working format. No account is required.

[Writing tools](#writing-tools) · [Workspace](#workspace) · [Books](#publication-projects) · [PDF and scans](#pdf-and-scan-reader) · [Extensions](#extensions) · [Review](#document-review) · [Presentations](#presentations) · [Install](#run)

![Melani showing an island journal in page layout with the document outline pinned](docs/screenshots/writing.png)

| Markdown and live preview | Reviewing a draft | Presentations |
| --- | --- | --- |
| [![Source and preview side by side in dark mode](docs/screenshots/split.png)](docs/screenshots/split.png) | [![Tracked changes beside the manuscript](docs/screenshots/review.png)](docs/screenshots/review.png) | [![Slide editor with speaker notes and thumbnails](docs/screenshots/slides.png)](docs/screenshots/slides.png) |

Open the **Command palette** with F1 or Ctrl/Command+Shift+P to find an action or customise shortcuts.

See the [roadmap](ROADMAP.md), [format compatibility guide](docs/compatibility.md) and [release checklist](REVIEW.md).

## License

[GNU Affero General Public License, version 3 only](LICENSE) (SPDX `AGPL-3.0-only`).

## Stack
- Quasar **2.36.0** (Vue 3, TypeScript strict, Pinia), Quasar CLI with Electron mode
- **Etesian Design Language** (`@etesian-design/quasar` 0.20.1, AGPL-3.0-only) as the Quasar theme. It provides the SCSS variables, theme CSS, brand colours, icon set and default component props. Light mode uses Etesian's default *hybrid* mode. Dark mode keeps Etesian's tokens but sets surfaces to true black (see `src/css/app.scss`). Setup lives in `src/boot/etesian.ts`, `src/css/etesian.scss` and `src/css/quasar.variables.scss`.
- CodeMirror 6 (source), Milkdown (WYSIWYG, uses ProseMirror and remark)
- Dexie (IndexedDB) for history, annotations
- `@modelcontextprotocol/sdk` (local MCP server)

## Run
Use Node.js 26 LTS and npm. With nvm, run `nvm install` in the repository root to use the version in `.nvmrc`. The Etesian packages are public. [GitHub’s npm registry](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-npm-registry) requires authentication even for public downloads. Locally, set `GITHUB_PACKAGES_TOKEN` to a GitHub personal access token (classic) with `read:packages`. The checked-in `.npmrc` reads that variable. Keep the token outside the repository.

```bash
npm ci --prefix src-electron
npm ci
npm run dev          # quasar dev -m electron
npm test             # vitest
npm run typecheck
npm run check:boundary   # UI must not import Node/Electron
npm run build
```

## Browser edition

Run `npm run dev:web` for development. Run `npm run build:web` to build the static site in `dist/spa`. Serve it from the root of an HTTPS origin or localhost. Keep the same origin and browser profile to retain access to local documents. The workflow uploads a browser artifact for manual and release builds. It does not deploy a site.

- **Import file** or drop Markdown or text to create an independent browser copy. Files with identical names have independent IDs.
- **Save in browser** stores edits in IndexedDB. **Browser library** reopens saved copies and lists recoverable drafts. Clearing site data or losing the browser profile can remove everything. Use **Download Markdown** for a portable backup. Export Word, HTML, ODT and EPUB, or use the print dialog for PDF. Presentations also export to PowerPoint.
- Folder browsing, local image paths, CLI tools, MCP and native PDF export are desktop-only. Browser and Android support optional on-device writing and compatible HTTPS assistants. The browser edition has no accounts, sync or hosted backend.

### Install and work offline

Open the production site over HTTPS or localhost. In **Browser library**, choose
**Enable offline use** and wait for **Ready offline** before disconnecting.
Use your browser’s install or Add to Home Screen command where available.
Installation and offline storage are separate choices.

Melani downloads the editor, reader and OCR data, icons, fonts, notices and matching source archive.
Documents remain in IndexedDB. **Remove offline app** removes Melani’s cached
files and leaves the library intact. Keep separate backups because clearing
site data or browser storage eviction can remove local work.

Serve the unmodified build at the root of a dedicated origin. The offline
download checks file integrity, so disable HTML rewriting or script injection
by proxies. Updates take effect after all Melani windows on that origin close.
The Android APK already bundles the editor and needs no offline setup.

## PDF and scan reader

Press **F1 → PDF and scan reader**. Choose a PDF, PNG, JPEG or WebP up to 32 MiB. Use the page controls and zoom to read beside your draft. PDF.js extracts available page text. For scans, select English or Greek and run local OCR on one or several pages. Recognition replaces the text box. Review the result for layout, columns and handwriting.

Enter a page number and press Enter to jump. With the preview focused, use Page Up and Page Down to move between pages or Home and End to reach the first and last pages. Choose **Open text as new draft** for one page. For several pages, check **Include page in draft** on each one, then **Open selected pages**. Melani keeps your corrections when switching pages and combines selected text in page order with page breaks. Open a draft before closing the reader or changing files to keep your edits.

**Page note** saves automatically on this device. Reopening the same bytes under a new filename retrieves the notes. Editing the PDF creates a different identity. Clear a note by deleting its text. **All notes as Markdown** creates a draft ordered by page. Save this draft for backup. Bookmark pages or select extracted text to comment on an excerpt. Detailed library backups include these annotations. Choose **Annotated PDF** to download a copy with page comments. Melani leaves the source file unchanged.

The browser offline cache includes the reader, OCR engine and English and Greek data. Enable offline use while connected before taking the app offline.

## Import Office files

The built browser edition also supports [read-only OneDrive imports](docs/guide.md#import-from-onedrive) with your own Microsoft application registration.

On desktop choose **Import Office file**. In the browser or Android app use
**Import file**. You can also drop a DOCX, ODT or PPTX onto the editor. Files in a
locally synced folder work like any other local file. No cloud account is needed.

Review the Markdown preview and conversion warnings before choosing **Create
Markdown copy**. Desktop asks for a new `.md` filename. Browser and Android
save an independent library entry. Each copy starts its own version history.
Cancel before saving to leave the library untouched. Importing again creates a
separate copy. The original is never used as the Markdown save destination.
Desktop records the source path with local history to prevent exporting the
copy back over that path. Clearing history removes that record.

For Word and ODT, the importer handles common headings, emphasis, web links, lists, checklists,
simple tables, page breaks and embedded PNG, JPEG and GIF images. Unsupported
images use labels. Conversion can lose
complex formatting, comments, tracked changes and other elements. Check the
preview before relying on a conversion. Choose unencrypted DOCX, ODT or PPTX files
up to 32 MiB with up to 12 MiB of selected XML and media. Old binary `.doc` and `.ppt`
files are unsupported.

## Workspace

Open **Workspace** in the toolbar or its overflow menu. Search scans the current
project on desktop or the local library on browser and Android, plus open tabs
and quick notes. Unsaved open text takes precedence. Reopen to refresh.
Combine words and exact tags such as `coast #research`, or select a tag.

Star a saved document or quick note to put it first in matching results.
Use the bookmark icon in the search field to keep a query or remove it.
On desktop, right-click a project folder and select **Pin folder** to keep it
above unpinned siblings. In the outline of a saved document, use the section
menu to bookmark a heading. The bookmark icon in the outline toolbar shows
only those headings, including ones inside folded sections.

Bookmarks live on this device. File and folder bookmarks use paths, so a
rename or move can require bookmarking again. Heading bookmarks use heading
names and their parent headings, with repeated names distinguished by order.

Write `[[Project brief]]` in Markdown. **Links** shows matching filenames
(without the extension), first headings and quick note titles in both directions.
Expand **Check workspace links** in **Links** to review missing destinations
and duplicate titles across the indexed files. Select the source to edit
the reference. Melani leaves the text unchanged until you edit it. Unlinked mentions are plain text
occurrences outside wiki links. Use the graph icon beside a result to explore
it. In **Graph**, filter by text, tag or relationship. Dashed lines indicate
mentions without a link. Select a neighbour to centre its connections.
Back and forward restore the previous centre, filters and page. Select a
title in the list to open it. **Templates** starts a separate document or quick note.

Save a file such as `Interview.template.md` in the project or library to add
a reusable template. Reopen **Workspace → Templates** to create a document
or quick note from its current Markdown, including open edits. The original
file remains editable. Template checklists count toward progress only in
the resulting copies.

**Tasks** gathers Markdown checklists from the same workspace. It shows the
overall completion count and hides finished tasks by default. Filter by task
or source name, then select a task to open its source. Edit the checklist
there and reopen the workspace to refresh progress.

Switch **List** to **Board** to drag tasks between To do, In progress and
Done. You can also select a task and use **Task status**, including on
phones. The board always shows all three columns. **Apply task** stages
document edits in open tabs for review and saves quick notes immediately.

Use **Scheduled** to plan a work day and **Due date** for the deadline.
**Calendar** marks both dates. Select a day to see its agenda, then choose
**Daily note** to open or create that day's local journal entry.
Completed tasks are hidden in the calendar unless **Show completed** is on.

Tasks stay in their original files. The board reads optional markers directly
after the checkbox, leaving later occurrences in the task description alone.

```md
- [ ] Draft introduction
- [ ] @doing @scheduled(2027-01-10) @due(2027-01-15) Review sources
- [x] Send outline
```

### Wiki links and embedded text

Use a Markdown filename without its extension, the document's first heading
or the title of a quick note. In a saved document's outline, open the menu
beside a heading and choose **Copy section link**. Prefix the copied link
with `!` to show its text in the rich editor or split preview.

| Markdown | Destination |
| --- | --- |
| `[[Travel]]` | The document or note named Travel |
| `[[Travel#Weather]]` | The Weather section in Travel |
| `[[Travel#^wind]]` | A paragraph ending in ` ^wind` in Travel |
| `[[#Weather]]` | A section in the current document |
| `![[Travel]]` | A read-only preview of the whole document |
| `![[Travel#Weather]]` | The heading and its subsections up to the next heading of equal or higher rank |
| `![[Travel#^wind]]` | Just the marked paragraph |

For example, end a paragraph with `The north wind peaks in July. ^wind`.
Use letters, numbers, underscores and hyphens in paragraph IDs. Keep headings
and IDs unique within each file. Select the link in rich view to open the
original. In Source view, use **Workspace → Links** to jump to a target.
**Check workspace links** flags missing or ambiguous names and anchors.

Embeds use the same local index as Workspace, including unsaved tabs.
Previews show plain text, omit front matter and leave nested references
unexpanded. They do not load images or follow external URLs. Edit the
original to change the preview. Markdown and document exports keep the
reference text and do not publish the linked document's contents.

### Document properties and collections

Collections can display a property table, a dashboard or a movable canvas with groups, zoom and portable layouts. The task planner supports repetition and daily reminders. See [Build a project dashboard](docs/guide.md#build-a-project-dashboard).

Open **Writing tools → Document properties** to add, update or remove text,
numbers, booleans, dates and comma-separated tags. Use the property name
`tags` for workspace tags. Melani writes YAML between delimiters at the
start of the Markdown file. For example,

```yaml
---
status: draft
tags: [research, coast]
reviewed: false
due: 2027-01-15
---
```

Source view shows the original header. Rich editing leaves it in place and
excludes it from the displayed body, writing statistics and published text.
Edit nested values, multiline entries or invalid YAML in Source view.
Raw Markdown downloads and workspace replacement include the header.

In **Workspace → Collections**, combine a property name, exact value, tag
and optional project-relative folder. A blank value tests for the presence
of a property. Names and values match regardless of case. Save a named filter
to reuse it on this device. Collections are scoped to the project or local
library and reflect the latest indexed documents, drafts and quick notes.
Deleting a collection only removes its filter.

### Find and replace across the workspace

Open **Workspace → Replace**. Choose the project or library with open tabs,
only open tabs, or quick notes. Open drafts take precedence over saved text.
Search runs locally against Markdown source, including headings, links,
templates and code blocks. Embedded image data is skipped.

Enable **Prose only** to limit changes to literal text inside individual
Markdown text spans. This skips front matter, code, image tags and link
destinations. **Studio → Style guide → Preview changes** starts a prose
preview using the saved rule. Select **Quick notes** separately to review
notes.

1. Enter the search and replacement text. Leave the replacement blank to
   delete matches. Literal search ignores case unless **Match case** is on.
2. Choose **Preview changes**. Clear a checkbox to skip a document or a single
   match. The count and **Select all** include results beyond **Show more changes**.
3. **Apply to drafts** opens edited documents in tabs. It checks the preview
   against current buffers and saved text first. No document is written yet.
4. Review the tabs or choose **Save eligible files**. This saves previously
   clean files one by one. Save untitled drafts and files with pre-existing
   edits individually. A conflict stops later saves and keeps earlier ones.
5. Return to **Workspace → Replace** to undo the group while the edited tabs
   are open and unchanged. Undo restores draft text. Save again to reverse
   any changes already written to disk. **Finish review** clears group undo.

Quick notes save together immediately through **Update selected notes**.
If a selected note changed, the whole update is cancelled. Undo checks note
contents again before restoring them. Group undo lasts for the current session.

**Regular expression** uses JavaScript patterns with Unicode and multiline
anchors. For example, find `^Chapter (\d+)` and replace with `Part $1`.
Use `$&` for the entire match, `$1` to `$99` for numbered captures,
`$<name>` for named captures and `$$` for a dollar sign. Empty matches,
more than 5,000 changes, excessive replacement output and searches exceeding
eight seconds require a narrower query. A partial preview cannot be applied.

### Desktop indexing exclusions

Opening a folder can save local history even for unopened files. Before opening
a project, use **Settings → History & storage → Project indexing** to exclude
names or project-relative paths, one per line. For example, `private` skips
that name anywhere and `research/interviews` skips that subtree at the root.
Matching ignores case. Wildcards are unsupported. The same list applies to
all projects. Reopen the folder to index newly included files.

Excluded items remain visible in the explorer. Opening one explicitly enables
normal editor history and search for its tab. Exclusions leave existing history
intact and do not prevent other tools from accessing files.

## Presentations

Use **Slide design** to save custom colours and layouts, apply a master to the deck, edit charts and set transitions. Embed local audio per slide. Supported browsers can record a WebM with embedded audio and optional microphone narration in Present mode. See [Present and record](docs/guide.md#present-and-record).

Choose **New presentation** with no document open, or **Presentation** to
preview the current Markdown file as a 16:9 deck. Use **Add slide** and
**Add speaker notes**, or write the markers on their own lines.

```markdown
# Field notes

- Two sites surveyed

<!-- notes -->

Mention the change in weather.

<!-- slide -->

# Next steps

Return in spring.
```

The first heading becomes the slide title. A standalone `---` surrounded by
blank lines also separates slides in presentation mode. It remains a horizontal
rule in a normal document. Notes run to the next separator or the end of the file.

To turn an article into a deck, choose **Split by heading** (**Split** on
small screens). The action appears when a heading can start another slide.
Choose how deep to split and review the slide titles. For example, **Headings
1–2** starts slides at H1 and H2 while keeping H3 subsections on their slide.
Headings in lists, quotes, code and speaker notes are skipped. Existing
breaks remain in place. Speaker notes stay with the final section of each
original slide.

**Create deck copy** opens a new unsaved Markdown tab. Save it separately
to keep the deck. The original tab and its edits remain intact.

Select a thumbnail to preview a slide. Drag it to a new position or focus it
and press Alt with Left or Right. On a phone, use **Slide design** to move
slides earlier or later. Speaker notes travel with the slide.

Use **Slide design** to choose Paper, Midnight or Sage for the current slide.
**Apply theme to all slides** preserves each layout. Standard puts pictures
on the right, Image left reverses that order and Centred centres the text.
A Markdown comment such as `<!-- design: Midnight / Centred -->` stores the choice.

Pick a built-in template to append a slide. **Create slide template copy**
opens just the current slide in a new, unsaved `.template.md` tab without
speaker notes. Save it in the workspace to reuse via **Workspace → Templates**.

**Comparison** and **Process** insert editable examples of bar charts and
flow diagrams. Use up to eight lines of up to 60 characters each. Bar values
must be non-negative numbers. Unsupported blocks remain readable as text.

```markdown
~~~bars
Drafts: 12
Published: 8
~~~

~~~flow
Draft
Review
Publish
~~~
```

Choose **Present** and navigate with the arrows or Page Up and Page Down.
The timer starts automatically. Select the clock to pause, resume or restart.
On desktop, choose **Open audience window** and move that window to the
projector or share just that window. It follows the current slide without
showing notes or controls. **Show notes** reveals notes on the presenter
screen, which is visible to viewers if you share your entire screen. The Markdown
source always includes notes. Document exports, slide PDFs and standard PPTX
exports omit them. Select **Include speaker notes** before choosing **PowerPoint (.pptx)** to include them for that export.

**Export slides** offers editable PowerPoint files on desktop, browser and
Android. Desktop can save slide PDFs directly. Browsers and Android use the print dialog.
Check the preview and split crowded slides before exporting.

PowerPoint import extracts titles, text, speaker notes and supported embedded
images into Markdown. **Slide design → Embed slide video** adds one local MP4 or WebM per slide, up to 16 MiB. PowerPoint export includes the video. Playback depends on the viewer and codec. During recording, play the video in the presenter preview to capture the moving image. **Insert slide image** embeds a PNG, JPEG or GIF up to 8 MiB in the Markdown file.
Linked images appear as labels. Simple bar charts export as editable PowerPoint charts with embedded data. Melani exports diagrams as PNGs with their
source in picture metadata and records design choices on the accent shape.
Reimport can recover these while the metadata remains intact. Complex layouts,
animations and other embedded
objects do not round-trip.

## Document export

Choose **Export…** for a separate copy of the active document, including unsaved
edits. Related notes stay separate. Conversion runs locally, including offline.

| Format | Desktop | Browser | Android APK |
|---|---|---|---|
| Word (.docx), OpenDocument Text (.odt), HTML, EPUB | Yes | Yes | Yes |
| PDF | Direct export | Print dialog where supported | System print dialog |

Choose **EPUB book** to publish the active draft as a reflowable ebook.
Set the title, author and language, add an optional JPEG or PNG cover (up to
8 MiB), and choose whether to include a title page. Select how many heading
levels appear in the contents. Hiding the contents page still lets readers
navigate by heading. Without headings, navigation links to the book text.

EPUB includes embedded PNG, JPEG and GIF images. Linked images use alt text.
Use embedded images to keep the book self-contained. Book options do not
change the Markdown or its page layout.

Word export preserves editable headings, emphasis, lists, tables, checklists
as symbols, code, quotations and web links. Inline base64 PNG, JPEG and GIF
images are embedded when the browser can decode them. Local paths and remote
images appear as text references in Word and ODT. Both exporters keep inline
images when they can be decoded and never fetch remote images.
See the [tested format matrix](docs/compatibility.md) for conversion limits.

Use **Page layout** to choose paper size. Put `<!-- pagebreak -->` on its own
line between paragraphs for a page break in printed and office documents.
Markdown footnotes become numbered references in document exports. Open
**Writing tools → Footnotes and citations** to insert a note or citation at
the caret, reuse an existing entry, or update its text everywhere it is
referenced. Use Source view for multiline or nested definitions.

Citations use ordinary Markdown footnotes with labels such as `[^cite-1]`.
Enter the formatted bibliography entry yourself. Exports collect cited
`cite-` entries under **Bibliography** and other referenced footnotes under
**Notes**, with a shared numbering sequence in order of first appearance.
In the browser or Android app, choose **Print / Save as PDF…** and select the
PDF destination if your browser or operating system offers one. On Android the
print preview works offline. Use embedded images and check paper size and
orientation before saving.

## Document images

Choose **Image…** in the formatting toolbar or **More tools**. Select **New
image** to insert at the caret or choose an existing picture to edit it.
Enter a path or URL, or embed a PNG, JPEG or GIF up to 8 MiB directly in
Markdown. Embedded files increase the document and history size.

Add alternative text for screen readers and a visible caption for readers.
Choose inline, left, centre or right alignment. The width slider sets a
percentage of the available space. At **Auto**, the image keeps its natural
size within the page. For predictable alignment in Word and ODT, place each
picture in its own paragraph. Office exports constrain embedded images to
the selected width and use text for linked images without fetching them.

Melani stores custom image formatting in a bracketed suffix on the Markdown
image title. Other readers may display this suffix in a tooltip. Editing
one use of a shared image reference converts that occurrence to inline
Markdown, leaving the shared definition intact. Removing an image changes
only the document. The original file stays on disk.

## Editing tables

In Document view, choose **Table** to insert a Markdown table. With the
caret in a cell, the same action opens **Table tools**. On phones, look
under **More tools**. Add, remove or move rows and columns, or align a
column left, centre or right. The header stays at the top and the last
body row and last column are protected. Use the editor's Undo to revert
an edit. Alignment carries through to HTML, PDF, DOCX and ODT exports.

Markdown pipe tables do not encode fixed column widths or merged cells.
Use **F1 → Worksheet** for XLSX and ODS workbooks, charts, formulas, CSV mail merge, column widths and horizontal merges. Save worksheet JSON to resume editing. [Worksheet and publishing examples](docs/guide.md#worksheets-and-letters) cover the export options.

## Writing tools

Open **Writing tools** from the toolbar or **More** menu. Select a heading
in **Outline** to jump to it. In split view this moves the source caret.
On wide screens, choose **Pin outline** to keep the navigator beside the
editor. Collapse a heading to hide its children in the outline. Drag between
sibling headings, use Alt with Up or Down, or open the heading menu to move a
whole section. Its subheadings move with it. **Undo section move** restores
the last move while the outline remains open and the text is unchanged.
Headings inside lists and quotes remain navigation targets. Use the slide
editor to reorder decks with speaker notes.

**Writing insights** shows average sentence length and the six most frequent
words of four or more characters appearing at least three times. The English
reading grade is an Automated Readability Index estimate for Latin-script
samples of at least 100 words. Treat it as an English-only estimate. Activity
counts user revisions in local history over the last seven calendar days.

In **Settings → Editing**, enable **Custom document style** for a shared body
font, size, line spacing, paragraph spacing and page margins. These preferences
apply across documents and HTML, PDF, DOCX and ODT exports. Narrow screens
limit page padding to keep text readable. Font availability depends on the
device. Source view, slides and Markdown files keep their own formatting.

The word count includes headings and table text and excludes code blocks and
link destinations. Reading time assumes 200 words a minute. Set a word goal
to track progress against the same target in each document. Clear it to disable.

**Focus mode** hides panels, tabs and formatting tools. Choose **Exit focus
mode** or press Escape to return. **Typewriter mode** keeps the active line
near the middle once you reach it. The first line starts at the normal top margin. Click the blank paper below a draft to continue at its end. The goal and typewriter
preference are stored locally.

When importing an Office file with a document open, use **Compare import with**
to see changes from the current draft or a saved local version. The comparison
uses the converted Markdown. Cancelling leaves the open draft untouched.
Creating a copy always saves an independent file.

In **File history**, select a revision, then choose the current draft or
another revision to compare against. Deletions are struck through and additions
highlighted. **Restore selected** restores the revision selected in the list,
regardless of the comparison target. Confirm the revision number before
restoring. The previous draft stays in local history. Save to write the restored draft.

On desktop, **Load Git history** adds up to 100 commits for the current file
path on the checked-out branch. Git must be available on the application PATH.
History browsing is read-only. **Workspace → Compare → Local Git** also offers confirmed branch changes and single-file commits for a tracked document. Compare commits, local versions and the draft
or choose **Open as draft** for an independent unsaved copy. Earlier filenames,
binary revisions and blobs over 4 MiB are outside this view. Local recovery
continues to work without Git.

## Notes workspace

Choose **Notes** in the toolbar or **More** menu and start typing. The first line
becomes the title. Melani saves each quick note locally as you type. On phones,
use the list icon to browse existing notes.

- Choose **Today** (the calendar icon on phones) to create or reopen the daily
  note for your device's local date. You can change its title. If a backup contains
  a daily note for an existing date, the restored copy becomes a regular quick note.
- Choose **Add task** or type `- [ ] Read draft`. Tap a checkbox beneath the editor
  to update its Markdown marker and the completion count.
- Pin a note to keep it at the top. Search text or select a tag such as `#research`.
- Type `[[Chapter one]]` to link to notes titled *Chapter one*. Open a matching
  note to see backlinks. Links match titles without regard to case. Renaming a
  title changes which references match. Duplicate titles show every match.
- Choose **Rename note** to review matching links before changing the first line.
  Select **Update links in quick notes** to change matching links in note bodies
  in the same save. This option is off by default and unavailable for duplicate
  source titles. Links in titles, code samples, project files and independent
  copies stay unchanged. Typing directly in the first line never rewrites links.
- **Open copy in editor** creates an independent Markdown draft. Save it as a
  file to include it in a project or desktop folder backup.

Quick notes live in this app profile, separately from project files. Clearing
app data removes them. The desktop app keeps quick notes outside project folders.
Use the browser or Android library backup to transfer quick notes on those platforms.

## Research, planning and capture

In **Studio → Research**, search your sources and open **Bibliography preview** to create a separate Markdown draft. Choose individual entries under **Sources to include**, or clear the selection to use every matching source. BibTeX and RIS imports include APA entries. Other sources contribute their titles and references, leaving private abstracts and quotations out. Reimporting identical entries skips duplicates. **Style guide → Check project wording** lists matching documents with the first five line references per document. It checks literal phrases in prose, skipping front matter and code.

Open **Workspace → Home** to search drafts and indexed research together. Use **Studio** for sources, characters, timelines and scenes. **Transfer** moves selected work between installations or imports other writing projects. Add extra attachments or opt in to sharing version history, review discussions and annotations. The project ZIP is unencrypted. See the [workflow guide](docs/guide.md#studio-and-project-transfer) for supported formats and limits.

Press **F1 → Capture and share** for dictation, read-aloud, handwriting or a direct device transfer. **F1 → Manage extensions** includes [local automation rules](docs/extensions.md#local-automations). A desktop installation can use a [portable profile](docs/recovery.md#portable-desktop-profile).

## Related notes

Open a saved `.md` file and choose **Related notes** from the toolbar or **More** menu.
Enter a label such as `research` and press **+**. Use **Save note** or press
Ctrl+S (⌘S on macOS) while typing in the note. Each note opens as a separate
document with its own history. Exporting the draft leaves the notes out.

To reuse an existing note, choose **Attach quick note**, search for the note,
then review its contents and edit the relationship name. **Attach copy** saves
a separate Markdown file alongside the document. Changes to either copy stay
independent. If the filename already exists, choose a different name.

On desktop, `chapter.md` discovers `chapter.research.md` in the same folder.
The closest matching parent wins by default, so `chapter.research.sources.md`
appears under `chapter.research.md` when both parents exist. To change this,
open the note itself and choose **Related notes → Parent document**. Pick
`chapter.md` to keep it directly under the chapter, **No parent** to hide it
from suggestions, or **Automatic** to follow the closest match again.
Choices are local to this profile. Refresh the panel after external changes
outside a watched project.

In the desktop file tree, right-click the document and choose **Rename…**.
Review the filenames and optionally select **Rename related notes** to include
nested notes. The default moves only the selected file. Melani leaves file
contents and wiki links unchanged. Local history, annotations and open tabs
follow renamed files. Deleting a file never deletes related notes.

File renames require hard-link support in the project folder. Melani reserves
new names before removing originals. Occupied destinations, including case-only
changes on case-insensitive volumes, are refused. An interrupted operation may
leave both names on disk. Check the folder before retrying.

Browser and Android notes belong to the saved library copy. Separate imports
with matching filenames stay independent. Library backups include parent choices within each group.

### Choosing an assistant

Start with the [connection, costs and privacy guide](docs/assistants.md). Choose **On this device** for local inference after a model download. Use **Writing review** to compare responses, save multi-step instructions or check a draft against a reference.

On desktop, choose **Settings → Assistants → OpenAI API → Add → OpenAI connection → Sign in with ChatGPT**. This uses the official Codex installation. Choose **Test connection** if you already use Codex. ChatGPT plan limits apply. For separately billed API usage, keep **OpenAI API** selected.

For Claude without a CLI, choose **Claude API → Add** and select Anthropic or **Claude via OpenRouter** before entering the matching API key. Both routes have separate usage billing. See the [assistant guide](docs/assistants.md).

For an eligible **Claude subscription**, select **Claude Code**, install the official tool once and choose **Sign in through Claude Code**. OpenAI also offers a separately billed **OpenAI API** route. Check [sign-in and costs](docs/assistants.md#sign-in-and-costs) before sending a request.

In **Settings → Assistants**, add or edit an Ollama or OpenAI-compatible
profile. Enter the server address and choose **Test connection**. Melani
requests the model list without sending a document or chat message. Choose
a model or enter its ID manually. A warning means the server did not list
that ID. Some servers allow models they do not advertise.

Changing the address or API key clears the previous test. Test again to
refresh the list. A **Local server** label describes the address Melani
contacts. Check whether that server forwards requests before sharing
private material.

### Preview prompts and restrict editor tools

In an empty chat choose **Edit suggestions** to save one reusable prompt per line on this device. Suggestions and **Preview note request** append to the editable message. Review the text, model and destination before pressing Enter or Send. Suggestions persist in settings, so avoid putting confidential passages in them.

See the [assistant guide](docs/assistants.md) for cancelling requests and undoing edits.

**Read-only editor tools** applies to every assistant in this installation. Melani allows listing and reading permitted documents, selections, annotations and project filenames. It refuses document edits, annotation resolution and opening additional files through its HTTP model and MCP tool handlers. The setting does not sandbox external CLIs, limit their independent file access or prevent content from being sent to a selected provider.

### Sharing notes with an assistant

On desktop, connect an assistant and type a message. Choose **Send with notes…**
to select individual related files. Review the message and note text, including
any unsaved edits, before choosing **Send with selected notes**. Cancel to keep
your draft. Pressing Enter in ordinary chat sends the message without attachments.

Melani leaves attached note bodies out of replayed chat history. Providers may
retain session context and replies may quote your notes. This control governs
attachments only. It does not restrict an agent’s existing file or tool access.

## Publication projects

Under **Workspace → Book**, check unresolved chapter links and add an alphabetical index with chapter numbers. See [book indexes and chapter references](docs/guide.md#book-indexes-and-chapter-references).

Open **Workspace → Book**. Save your Markdown chapters first. Drag chapters
or use the arrows, assign optional part names, set a goal and choose styles
under Publication settings. Related files, templates, research folders and
documents marked `publish: false` start unchecked. Check selections before
publishing. The preview uses the workspace snapshot including open drafts.
Reopen Workspace after external changes.

Desktop projects read and save a root `book.yaml` with relative chapter paths.
The browser, Android and loose files use Load and Download with unique filenames.
Save or download before leaving the tab. Loading a manifest selects only listed
chapters. Use manifests generated by Melani as saving rewrites the YAML.
Compile creates PDF (print dialog on web), DOCX, ODT or EPUB. Choose EPUB
artwork per export. Use embedded images for portability. Selected wiki links
become chapter numbers, embeds remain references, and chapter footnotes are
numbered across the book. Use unique reference-style link definitions.

## Commands and shortcuts

Open **Command palette** from the toolbar or press F1 or Shift+Ctrl+P
(Shift+Command+P on macOS). Search, move with arrows and press Enter.
Select the keyboard icon, choose an available command and press Ctrl or
Command with a letter, number or comma, optionally adding Shift. Tab cancels recording and moves focus. Select a customised command with the arrow keys and use **Reset** to restore its default. Assignments stay local. System and browser
shortcuts may take priority.

### Extensions

Choose **F1 → Manage extensions** to download an example, inspect templates and install a local command pack. The example creates revision briefs and excerpt cards as new Markdown drafts. WebAssembly commands require separate execution and input permissions. Packs can be disabled or removed. See the [command pack guide](docs/extensions.md) for the file format and placeholders.

## Document review

Use F1 → Review to track net Markdown edits against a local accepted baseline. Saving writes the working text including pending edits. Accept updates the baseline and reject edits the working draft. Use **Previous changes** and **Next changes** to review edits in groups of 100. Select text for threaded comments, replies and resolution. Exchange opens a review JSON file as a separate draft. Packages contain both texts, discussions including resolved comments, and recorded review decisions. Reviewer names are self-declared. Save new drafts before closing.

### Compare and merge

Workspace → Compare shows two Markdown texts and their differences. Create named checkpoints or editable branches on the left document. Save branch edits before switching views. On desktop, load Git revisions from the current branch for a tracked file. Pick a common ancestor to merge lines, or select a branch to use its starting text. Resolve conflicts individually. Opening a version or merge creates a new unsaved draft. Versions and review state are local to this installation.

## Interface language

Choose English, Ελληνικά or Deutsch during setup or in **Settings → Appearance**. Greek and German cover setup, navigation, command search, capture, worksheet controls, review actions, Studio and project transfer. Some tools and messages still use English. This preference is independent of spelling and OCR language.

## Project search by meaning

On desktop, **Search entire project** in the assistant options searches Markdown with a local Ollama embedding model. Review passages before sharing them. See [project search and index storage](docs/assistants.md#project-search-and-index-storage).

## Local writing aids

In the rich editor, use fenced `mermaid`, `latex` or `math` blocks, or single-line `$x^2$` and `$$x^2$$` expressions. Previews appear alongside editable Markdown. Use fences for complex TeX so Markdown formatting does not split the expression. Document exports embed rendered diagrams and formulas as PNG images where rendering succeeds. Diagram configuration directives, HTML and external resources are restricted.

Writing tools → Spelling checks US English and Greek locally with automatic or manual language selection. Choose a suggestion, ignore a word once or add it to your personal dictionary on this device. Checks skip front matter, links, code and dollar-delimited math. See the [English](public/dictionary-en-LICENSE.txt) and [Greek](public/dictionary-el-LICENSE.txt) dictionary notices.

For grammar suggestions, open **Writing tools → Grammar** with a local LanguageTool server running on port 8081. Under **Settings → Editing**, custom document styles can add running headers, footers and page numbers. See the [writing guide](docs/guide.md#write-and-reuse-passages).

## Private workspaces and local copies

Choose **F1 → Encrypted workspace** to create a password-protected Markdown file or copy the active draft into one. Save the encrypted download before locking. Enable encrypted history for local autosave, revision recovery and a five-minute idle lock. The private editor supports Markdown and rich editing. Copying a draft does not encrypt or erase its original.

**Settings → Setup & reset → Local backups and preferences** offers external desktop project backups, scheduled copies of open drafts, writing preference transfer and manual downloads. See [what is included](docs/recovery.md#scheduled-local-copies).

## Library backup and restore

On Android and in the browser, save edits and choose **Back up library**. The default includes saved documents, related notes and quick notes. **Include version history and annotations** also preserves saved file history, assistant annotations, reviews, checkpoints, branches, reader annotations and personal words. Store the unencrypted JSON privately. It may contain deleted text.

Use **Restore backup** to preview the archive and **Restore copies** to create separate documents. On desktop, copy project folders and export reviews separately. See [Backups and recovery](docs/recovery.md) for exclusions and troubleshooting.

## Desktop updates

In Settings → Setup & reset, use **Check now** or enable **Check on startup** to query GitHub for stable releases. Startup checks are off by default. Signed stable Windows and macOS builds can also download a stable update at startup and install it when you quit. Enable this separately in the same settings panel. Changes take effect on the next launch. Unsigned packages, Linux and Android use manual installation.

## Android APK

Install `melani-<version>-android.apk` from Releases on Android 10 or newer with an up-to-date Android System WebView. This universal APK works offline. Internet access supports optional model downloads and cloud assistants. It uses the same Etesian editor as the browser build and has its own on-device library. Import makes a copy. Use **Download Markdown** or **Export** to write a separate file through the system picker. Download backups before uninstalling or clearing app data.

To build locally on macOS or Linux, set `ANDROID_HOME` to an SDK with platform 36 and build tools 37.0.0. Use JDK 21, Node 26 and the npm installation above. Run `npm run build:android` and look in `dist/android`. No Play Store or Android Studio project is required.

Android updates must use the same signing certificate. Set the Actions secrets `ANDROID_KEYSTORE_BASE64` (a base64-encoded PKCS12 keystore with alias `melani`) and `ANDROID_KEYSTORE_PASSWORD` (same password for store and key). Keep a private backup of both. For local signed builds, set `ANDROID_KEYSTORE` to the private file path and use the same password variable. Automatic releases require the persistent signing key. Local and manual builds without a configured key generate a temporary test certificate. Those APKs require uninstalling before replacing them with a differently signed version.

## Docker and GitHub Container Registry

The browser image serves static files with Nginx as a non-root user on port 8080. User documents remain in the browser. The container needs no database, persistent volume or runtime token. Use localhost for development and an HTTPS reverse proxy for remote access. The app uses secure-context browser APIs.

After the npm installation above, build and run locally with Docker Desktop or Docker Engine.

```bash
npm run docker:build
sh scripts/check-image.sh
docker run --rm --read-only --tmpfs /tmp:rw,noexec,nosuid,size=32m --cap-drop ALL -p 127.0.0.1:8080:8080 melani:local
```

Open [localhost:8080](http://localhost:8080). The Dockerfile expects a fresh `dist/spa` from `npm run build:web`. The browser build bundles LICENSE.txt and source.zip, accessible from the editor's welcome screen. The image contains the static browser distribution and server configuration. npm authentication stays on the build host.

The [Desktop and browser workflow](.github/workflows/desktop.yml) builds and tests the container on pull requests and main. After checks pass, it can publish one multi-architecture image for Linux AMD64 and ARM64 at `ghcr.io/<owner>/<repository>` in lowercase.

| Trigger | Registry tags |
|---|---|
| Automatic stable release such as `v0.1.0` | `v0.1.0`, `latest`, `sha-<full-commit>` |
| Automatic prerelease such as `v0.2.0-beta.1` | `v0.2.0-beta.1`, `beta`, `sha-<full-commit>` |
| Manual run on the default branch with **Publish a commit-tagged browser image** selected | `sha-<full-commit>` |
| Any other manual run, main push or pull request | No push |

Each stable release updates `latest`. Prefer a version or digest for a fixed deployment. The publishing job uses the built-in GitHub token with `packages: write`. If an existing package has the same name, grant the repository Actions write access. After the first push, check the package visibility in GitHub and select public if anonymous pulls are intended. Replace the image name in the example with the actual lowercase owner and repository.

```bash
docker run --rm -p 127.0.0.1:8080:8080 ghcr.io/memphisx/melani:v0.9.0
```

## Saving and recovery

Desktop saves stage a file in the destination directory and check the previous contents before replacement. Conflicts leave the editor open and offer **Save a copy**. Files with multiple hard links require a new destination. New files require a filesystem that supports hard links. Existing Unix permission bits are copied, but extended metadata such as ACLs and file tags may change.

Both editions keep local recovery drafts in IndexedDB, including untitled edits. A crash can lose the last changes before a checkpoint completes. Open **Recover drafts** on desktop or **Browser library** on the web. Recovery creates an unsaved copy. Other open sessions can have active drafts in the list. Save the recovered copy before deleting its original draft. Clearing version history is separate from deleting drafts and browser documents.

API keys default to session storage. Named cloud profiles can opt into OS-protected storage on desktop and Android. On first launch the app removes previous API key values from stored settings and retains them in memory until reload or exit. Keep a copy in a password manager and enter the key again in the assistant profile after restarting.

## Editor integration tests

Build both editions before the Playwright tests. Local tests use installed Google Chrome and a temporary Electron profile. CI uses Playwright Chromium and Xvfb, with additional Firefox, WebKit and LibreOffice checks.

```bash
npm run build -- --skip-pkg
npm run build:web
npm run test:editor
npx playwright test -c playwright.compat.config.ts
# Extended keyboard, touch, tab and layout tests (macOS/Linux)
MELANI_STRESS=1 npx playwright test -g 'paper clicks'
MELANI_STRESS=1 npx playwright test -c playwright.compat.config.ts -g 'paper clicks'
# Refresh the four README images using the built SPA and Playwright Chromium
node scripts/screenshots.mjs
```

## Architecture: the host boundary
The UI never imports Node or Electron. The SPA uses `src/services/browser.ts` for local files and downloads. Everything native goes through one typed contract:

- `src-shared/host-api.ts`: `HostChannels` (request → response) and `HostEvents` (pushed events). Plain JSON only.
- `src/boot/host.ts`: typed `host.call()` / `host.on()` on top of a 2-method `HostBridge` (`invoke`, `on`).
- `src-electron/`: the only Electron code. The preload exposes the bridge. `electron-main.ts` maps channels to small services: `fs`, `watch` (chokidar), `process` (generic spawn/stdin/kill), `mcp-server` (relay only), dialogs.

To port to another host (e.g. KlainMainLang with a WebKit SPA), implement `HostBridge` and the channels in `HostChannels`. Editor logic, history, annotations, agent adapters and MCP tools live in the UI. See [the review](REVIEW.md) for host-specific work and test gaps.

## Desktop files and assistants
- **Files**: open a file or a folder (explorer on the left, filtering, new file), tabs with unsaved markers, ⌘P quick-open, recent folders, reload or warn when a file changes on disk.
- **Views**: Document (WYSIWYG), Side by side (editable source on the left, read-only preview on the right, synced scroll), Source.
- **History** (IndexedDB): a version is recorded when a file is opened, saved, changed on disk, edited by an assistant or restored. Versions are stored as diff-match-patch patches with a full copy every 20 versions. History → diff/restore. *File → Recover deleted files* rewrites a deleted file from its last version. Settings → History & storage shows usage and can prune automatic file history by age, project or across all projects. Review data and page notes are separate.
- **Notes for the assistant**: select text, then *Note for assistant* (⇧⌘M). Notes are stored outside the .md file and anchored by quoted text plus surrounding context, so they survive edits. They are highlighted in both editors. *Preview note request* prepares an editable message.
- **First run**: a setup wizard covers the theme (System, Light, or Dark in true AMOLED black), the default view, and whether to enable AI. If AI is on, it asks which assistant types to support and has you add named assistants. Run it again from Settings → General.
- **AI is off by default.** While it is off, the assistant sidebar, assistant annotations and MCP are disabled. Quick notes, related notes and review comments work independently.
- **Assistants are named profiles.** You can add several per type, for example *Claude — Personal* and *Claude — Work* (each with its own `CLAUDE_CONFIG_DIR`), or one Ollama server per machine. Manage them in Settings → Assistants. Profiles indicate whether data stays on this machine or leaves it. Use *Test connection* where available before sharing a document.
  - **Claude Code**: runs the local `claude` CLI with stream-json input and output, keeps one process per conversation, and uses the editor's MCP server. Melani disables Claude’s built-in `Edit` and `Write` tools. Review the CLI’s own permissions separately.
  - **Ollama**: `/api/chat` with streaming and tool calling. Tools run in-process.
  - **Claude API** and **OpenAI API** use the provider directly with an API key, streaming and editor tools. API billing is separate from consumer subscriptions.
  - **Gemini, Groq, Mistral, DeepSeek and OpenRouter** use named API profiles. Set the rates for your chosen model to enable local cost estimates.
  - **Codex** uses the installed CLI for read-only advice. **On this device** runs a downloaded writing model locally. **LM Studio** connects to a compatible local server.
  - **Hermes / OpenAI-compatible API**: streaming tool calls.
  - **Hermes Agent CLI**: `hermes chat -q`, with the MCP URL and token passed in env vars.
- **Projects are connected to assistants.** The first time you use AI in a project (or on loose files), you pick which assistant that project's documents may go to. Picking an assistant the project isn't connected to shows a warning, because some documents may only be allowed on specific subscriptions (local only, or a company Enterprise account). You can then *also allow* it, *only allow* it, or keep the current one. Settings → Assistants → Project connections lists every project's connected and default assistants.
- **MCP tools** (`src/services/mcp-tools.ts`): `list_documents`, `get_document`, `get_selection`, `list_annotations`, `get_annotation`, `apply_edit`, `replace_document`, `resolve_annotation`, `list_project_files`, `open_document`. Served over Streamable HTTP on 127.0.0.1 on a random port.
  - **One token per assistant.** Each assistant gets its own bearer token. Every call is tagged with that assistant and is refused unless the assistant is enabled and connected to the open project. Assistants only see that project's documents. Tokens rotate each time an assistant's CLI is started, and are revoked when the conversation is reset or the assistant is removed. Unknown tokens get HTTP 401.

## Desktop builds

See the [release verification checklist](REVIEW.md) for outstanding platform checks.

[GitHub Actions](.github/workflows/desktop.yml) checks pull requests and pushes to `main` and `beta`. For a packaging preview, use **Actions → Desktop and browser → Run workflow**. Manual runs never create a GitHub Release.

### Automatic releases

Push or merge Conventional Commits to `main`. With squash merges, use the convention in the final commit title. CI examines the commits since the highest reachable stable release tag and applies the largest change once per push.

| Example | Effect |
|---|---|
| `fix(editor): preserve the last edit` | Patch, also for `perf:` and `revert:` |
| `feat: add spell checking` | Minor |
| `feat(api)!: change the host protocol` or a `BREAKING CHANGE:` footer | Major |
| `docs:`, `test:`, `ci:`, `chore:` or unstructured messages alone | Checks only |

The first qualifying release uses the initial version in package.json (`0.1.0`), or `1.0.0` for a breaking change. After that, Git tags determine the version. CI sets package metadata in the build workspace without committing a version change. No manual tag is needed.

The optional `beta` branch creates numbered prereleases such as `v0.2.0-beta.1` without changing `latest`. Keep it current with `main`. Merge qualifying commits into `main` for a stable release.

After checks, six desktop builds and APK verification pass, CI verifies the desktop checksums, assembles the downloads and publishes the GHCR image. The final job creates the version tag at the tested commit and a GitHub Release with generated notes, 12 desktop files, one Android APK, a browser ZIP, the source archive and one combined SHA256SUMS file. The release job alone requests `contents: write`. Desktop packages are unsigned.

| Platform | Architectures | Files per architecture |
| --- | --- | --- |
| macOS | x64, arm64 | DMG, ZIP |
| Windows | x64, arm64 | NSIS installer EXE, ZIP |
| Linux | x64, arm64 | AppImage, tar.gz |

By default both macOS jobs run on Intel hosts with explicit Electron targets. CI checks the architecture of the executable in each ZIP and verifies the corresponding DMG.

Each desktop artifact includes SHA256SUMS. Desktop builds are unsigned by default. See [desktop signing and native ARM64 checks](CONTRIBUTING.md#desktop-signing-and-native-arm64-checks). On Linux, make the extracted AppImage executable before launching it. To build locally on the target OS, run `npm run build -- --arch arm64 --publish never` or substitute `x64`. Look in `dist/electron/Packaged/`.

GitHub Actions passes its automatic `github.token` to npm through `GITHUB_PACKAGES_TOKEN` with `packages: read`. No personal token secret is configured. If installation fails with 403, check the workflow permissions and the package’s Actions access settings.

The source archive contains the tagged commit. To reproduce the build version locally, run `npm pkg set version=0.1.0` with the release version before building.
