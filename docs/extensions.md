# Writing a Melani command pack

Press **F1 → Manage extensions → Download example** or copy the [Writing pack](../src/assets/writing.json). Choose **Import command pack**, inspect its templates and select **Install commands**. The pack appears in the command palette and supports the same keyboard shortcut settings as built-in commands.

Open a document and run **Writing · Revision brief** to start an outline and list unfinished tasks. Select a passage and run **Writing · Excerpt card** to create a research note. Save the resulting draft where you want it. The original remains open.

## File format

A UTF-8 JSON file up to 64 KiB supplies one to twenty commands. Set `format` to `melani-commands-1`. Give the pack a unique `id` and a display `name`. Each entry in `commands` has its own unique `id`, a `label` and a Markdown `template`. Identifiers start with a lowercase ASCII letter and contain up to 48 lowercase letters, digits or hyphens. Names and labels have a 64-character limit.

~~~json
{
  "format": "melani-commands-1",
  "id": "journal",
  "name": "Journal",
  "commands": [
    {
      "id": "daily",
      "label": "Start a field entry",
      "template": "# Field entry · {{date}}\n\n## Location\n\n## Observations\n"
    }
  ]
}
~~~

| Placeholder | Value |
| --- | --- |
| `{{date}}` | Local date in YYYY-MM-DD form |
| `{{name}}` | Active tab filename |
| `{{selection}}` | Selected text, required when used |
| `{{document}}` | Full working Markdown, including unsaved text and metadata |
| `{{outline}}` | Headings as a nested list |
| `{{tasks}}` | Unchecked Markdown checklist items |
| `{{words}}` | Word count from Writing tools |

Substitution runs once. By default output opens as ordinary editable Markdown with a size limit of two million characters including template overhead. A template using only literal text and the date works without an open document.

Commands require manual invocation. They cannot call the host bridge or assistant APIs. As with imported Markdown, check links, embedded content and private text before sharing. Installed packs are stored in this profile. Keep the original JSON for backup. Disable a pack to hide its commands, or remove it to clear its shortcuts. Remove an old pack before installing a replacement with the same ID.

## Transform a draft

A command can include an optional `steps` array. For example, use `"template": "{{selection}}"` and `"steps": ["trim", "unique-lines", "sort-lines", "quote"]` for a sorted quotation list. Other operations are `uppercase` and `lowercase`.

Melani shows the operations before installation. A dedicated worker receives only the expanded text and the names of up to eight built-in operations. It stops after five seconds. Line operations accept at most 50,000 rows. Results open in a separate draft by default. Packs cannot supply executable JavaScript.

## WebAssembly commands

The [Exclaim example](../src/assets/plugin.json) appends an exclamation mark to a selection. To add a module, set the command's `wasm` field to its base64-encoded binary. The pack size limit still applies. Grant **Run WebAssembly** and each requested template field under **Manage extensions**. The date needs no grant. You can revoke individual permissions, disable the pack or remove it. Built-in template commands continue to work without module permissions.

Melani expands the template and applies any built-in steps first. Each invocation gets a fresh worker and imports only `melani.memory`, a fixed 64-page memory. There are no host functions, file handles or network APIs. The host places UTF-8 input at offset zero and calls `transform` with the byte count. Write UTF-8 output at offset zero and return its byte count. The worker rejects invalid lengths and invalid UTF-8. The buffer holds 4 MiB and the draft limit is two million UTF-16 code units. The five-second worker timeout also covers module startup.

```wat
(module
  (import "melani" "memory" (memory 64 64))
  (func (export "transform") (param $n i32) (result i32)
    (i32.store8 (local.get $n) (i32.const 33))
    (i32.add (local.get $n) (i32.const 1))))
```

## Results and metadata

The optional `output` field accepts `draft` (default), `report` (read-only text) or `append` (a proposed addition). An addition requires a separate permission and an explicit click on **Append to document**. Changing the target document or revoking the permission invalidates the proposal.

Use `{{properties}}` to receive a JSON object containing front matter fields with dotted names for nested keys. This requires the properties grant. The following entry can be added to a pack's commands array.

```json
{"id":"metadata","label":"Inspect metadata","output":"report","template":"{{properties}}"}
```

## File commands, replacements and workspace views

Add these entries to a pack's `commands` array. Each capability needs its own grant. Revoke access or disable a pack from **Manage extensions**.

```json
[
  {"id":"import-text","label":"Import transcript","input":"file","template":"# {{name}}\n\n{{document}}"},
  {"id":"export-tasks","label":"Download checklist","output":"export","extension":"md","template":"{{tasks}}"},
  {"id":"revise","label":"Remove duplicate lines","output":"replace","steps":["unique-lines"],"template":"{{document}}"},
  {"id":"inventory","label":"Project inventory","output":"workspace","template":"{{name}} · {{words}} words\n{{outline}}"}
]
```

A file input uses the chosen text file (up to 2 MB) as the source and always opens a new draft. Export previews text before download. The extension is txt by default, with md, json and csv also supported. Templates must supply any format-specific escaping. Replace previews the full proposed document and checks the target again before applying. A workspace view renders the template as plain text for up to 100 matching pages, displaying up to 4,000 characters each. Filter by filename or click a result to open it. Views cannot use transformations, WebAssembly or editor selections.

## Local automations

Open **F1 → Manage extensions → Local automations**. Choose a document event, optional filename and content filters, then a local action and **Add rule**. For example, choose **Edited**, enter `chapter` in the filename filter and select **Word count**. Counts appear after a second without edits. Both filters are case-insensitive substrings.

Rules apply across the current profile. **Moved** refers to a path change for an open document. **Saved** can copy the entire saved text into a fresh, unencrypted quick note on each matching save. Use a narrow filter and disable the rule when finished. Deleting a rule leaves existing notes intact. Rules never invoke an extension or an assistant.
