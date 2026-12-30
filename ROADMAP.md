# Melani roadmap

Melani is a local-first workspace for writing, research, notes and presentations.
Markdown stays the internal format and the default file type. A writer can collect
sources, draft a chapter, send an editable Word copy to a reviewer and present
the main ideas without putting their research notes in the published files.

These are proposed milestones. Version numbers describe priorities and may
change as releases are generated from commits.

## v0.3 · Protect work and add related notes

- Add library backup and restore with a preview, conflict handling and tests
  for recovery after interrupted writes. Test Android upgrades with saved work.
- Let writers open related Markdown files beside a draft. Use an Etesian
  side panel on wide screens and a switchable full-screen view on phones.
  Keep the draft's cursor and scroll position when switching.
- Keep existing selection annotations for feedback on a particular passage.
  Related notes are independently editable documents with their own history.

### How related files work

Given a project folder containing the following files, opening
`document1.md` shows **research**, **interview with Maria** and **review.v2**
in the related notes panel.

```text
document1.md
document1.research.md
document1.interview with Maria.md
document1.review.v2.md
document10.md
```

Match the full stem, a literal dot, a nonempty free-form label and the final
`.md` in the same folder. Respect filesystem naming rules. Melani suggests the longest matching
stem. Writers can pin or dismiss it in Related notes. For example, adding `document1.review.md` makes it a possible
parent of `document1.review.v2.md`. Desktop file renames preview related
filenames and collisions. Including related files requires explicit opt-in.

Use the same convention in the browser and Android library within a project.
Keep notes out of exports by default. For assistant requests, let the writer
select individual notes, preview exactly what will be sent and remove any
item before sending. A filename match alone grants no assistant access.

## v0.4 · Quick notes and offline use

- Open a dedicated Notes view directly into quick capture. Save an untitled
  local draft immediately, derive its title from the first line and let the
  writer file it into a project or attach it to an existing document later.
- Notes supports search, pins, tags, checklists, daily notes, wiki links and
  backlinks. Rename previews matching quick-note references and can update
  unambiguous links in the same local transaction.
- Support installable offline browser use, storage warnings and direct local
  file access where available. Improve Android file opening and sharing.

## v0.5 · Document exchange and project tools

All editions export Word (.docx), ODT and HTML. Desktop also exports PDF.
Browser and Android use the print dialog for PDF where available. Test
headings, lists, tables, images, links, Unicode and page breaks with sample
documents. Check exported files in Word and LibreOffice.

Local DOCX and ODT import previews Markdown and creates an independent
copy with its own history. Reimport creates another copy. The import preview compares the conversion
with the open draft or a saved Markdown revision.

Desktop history optionally compares local Git commits, saved revisions and
the current draft. Recovery remains available without Git.

## v0.6 · Presentations and distribution

Markdown decks now support live preview, presenter mode, speaker notes and
local PPTX import into independent copies. Writers can preview a split by
heading level and create a separate Markdown deck. PowerPoint export includes notes
only on request. Slide PDFs omit notes and use desktop export or browser and Android print.

- Verify exported slides in PowerPoint and LibreOffice, including image
  placement, long titles and speaker notes.
- Pursue desktop code signing, notarisation and verified updates.

## v0.7 · Knowledge management

Workspace search spans Markdown files, open drafts and quick notes. Explore
tags, wiki links, backlinks, unlinked mentions and the local graph. Templates
start new documents or notes.

## v0.8 · Writing and productivity

Writing tools include a navigable outline, word targets, reading statistics,
focus and typewriter modes. History compares saved revisions with each other
or the current draft. Android supports document and slide PDF printing.

## Planned work by area

These are working priorities, independent of release numbers. Keep Markdown
portable, work offline and use Etesian controls within the existing interface.
Extend existing features where available.

### Writing and publishing

The outline can be pinned beside the editor, folded and reordered by section.
Optional typography, page margins, line spacing and paragraph spacing apply
to the document view and exports. Writing insights show sentence length,
estimated English reading grade, repeated words and recent revision activity.

Table tools insert, remove, reorder and align Markdown table rows and columns.
Explore fixed widths and merging only with a format that can preserve them.

Document images can be linked or embedded, resized, captioned, aligned,
replaced and removed from Markdown without deleting the underlying asset.

Workspace replacement previews literal and regular-expression changes with
case sensitivity, per-match selection and group undo. Document edits are
staged in tabs. Quick notes use a separate transactional update.

Writing tools support inserting, editing and reusing Markdown footnotes and
citations. Document exports group citations in a bibliography.

EPUB export supports book metadata, cover art, an optional title page,
heading depth and a separate reader navigation document.

### Knowledge management

Writing tools edit typed YAML properties. Workspace collections save filters
by property, tag and project folder on the local device.

Workspace tasks include a draggable Kanban board and a calendar with daily
notes, deadlines and scheduled work. Both update Markdown checklists.

Graph navigation supports back and forward, text and tag filtering, and
separate views of backlinks, outgoing links and unlinked mentions.

Workspace supports saved searches and starred documents and notes. The
desktop file tree pins folders and the outline bookmarks sections.

Wiki links navigate to documents, headings and marked paragraphs. Read-only
text embeds display one level of referenced content in rich and split views.
Exports keep the original references.

### Long-form projects

Workspace → Book stores order, parts, styles and export settings in
`book.yaml`. Drag chapters, preview the combined manuscript and track a
word goal. Character, location and research templates support planning.
Compile selected chapters to PDF, DOCX, ODT or EPUB. Research and related
notes are excluded by default.

### Editing and review

Review tracks net changes against an accepted baseline. It supports
threaded selection comments and portable review packages. Workspace →
Compare offers named checkpoints, alternative text branches, document
comparisons and three-way merges into a new draft. Desktop users can
include local Git revisions.

### Presentation authoring

Slide thumbnails support dragging and keyboard reordering. Themes, layouts
and reusable slide templates use portable Markdown. The presentation timer
and speaker notes stay on the presenter screen when a separate audience
window is open. Bar charts and process diagrams retain their source during
direct PowerPoint round trips. Verify edits in third-party applications
against the [format matrix](docs/compatibility.md).

### Additional opportunities

The command palette supports custom shortcuts. The rich editor previews
Mermaid and LaTeX. Writing tools checks US English with a local personal
dictionary.

Remaining work includes the following items.

- **Medium** — Local OCR, PDF reading and annotations, improvements to the
  existing assistant integrations below, and a plugin and extension architecture.
- **Future** — Encrypted local workspaces.

## Desktop writing assistants

Melani already supports Ollama, OpenAI-compatible APIs, Claude Code and
Hermes CLI. Keep AI optional and use the existing assistant settings, chat
panel and project permissions.

- **Setup and reliability** — Show the selected model in the assistant menu,
  flag unlisted models without replacing custom IDs, explain connection
  failures and surface errors during streaming. Show the model and destination
  in the related-note preview.
- **Next** — Let writers customise the existing chat suggestions and preview
  prompts before sending.
- **Later** — Offer a review-only workflow that enforces read-only tool access
  across HTTP and CLI assistants. Verify parity before exposing the option.

## v1.0 · Release readiness

Verify packaged applications across supported platforms, including accessibility,
offline use, upgrades, recovery and large projects. The [format matrix](docs/compatibility.md)
records verified conversions and remaining native application checks.

## Deferred decisions

Direct Microsoft 365 and OneDrive access is an optional future integration.
Local files already available through the operating system come first.
Managed sync, accounts, hosted storage and collaboration remain separate
commercial product decisions. The same applies to team administration,
managed AI, hosted backups, publishing and enterprise integrations. Review
licensing separately before developing proprietary services. No cloud provider or new backend is required
for the planned local workflows.

## Deferred · KlainMainLang prototype

Reuse the Quasar and Etesian interface. Keep relationship matching, conversion,
search and slide parsing in shared TypeScript. Isolate filesystem access,
native dialogs, printing and updates behind platform adapters. Exercise the
same open, save, restore and export fixtures against both desktop hosts.
