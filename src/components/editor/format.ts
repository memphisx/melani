export type FormatCmd =
  | 'bold' | 'italic' | 'strike' | 'code'
  | 'h1' | 'h2' | 'h3' | 'paragraph'
  | 'bulletList' | 'orderedList' | 'taskList' | 'quote'
  | 'codeBlock' | 'hr' | 'table' | 'link' | 'image'
  | 'undo' | 'redo';

export interface EditorSelection {
  text: string;
  /** offsets into the markdown source when known */
  start: number;
  end: number;
}

/** Common surface every editor exposes to the toolbar, annotations and MCP. */
export interface EditorHandle {
  exec(cmd: FormatCmd, arg?: string): void;
  focus(): void;
  getSelection(): EditorSelection | null;
  insertReference(label: string, body?: string): boolean;
  insertImage(markdown: string): void;
  /** insert inline Markdown at a window point (a drop), or at the cursor */
  insertBlock(markdown: string): void;
  insertAt(markdown: string, at?: { x: number; y: number }): void;
}
