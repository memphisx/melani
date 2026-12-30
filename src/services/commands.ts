export function chord(e: Pick<KeyboardEvent,'ctrlKey'|'metaKey'|'altKey'|'shiftKey'|'key'>, mac: boolean) {
  if (!(mac ? e.metaKey : e.ctrlKey) || e.altKey || !/^[a-z0-9,]$/i.test(e.key)) return '';
  return (e.shiftKey ? '⇧' : '') + '⌘' + e.key.toUpperCase();
}
export function shortcutError(key: string, id: string, assigned: Record<string,string>) {
  if (!key) return 'Use Ctrl or Command with a letter or number and optional Shift.';
  if (/^⌘[AXCVZYRQT]$/.test(key) || key === '⇧⌘Z' || key === '⇧⌘P') return 'This shortcut is reserved.';
  return Object.entries(assigned).some(([name,k]) => name !== id && k === key) ? 'Shortcut already assigned.' : '';
}
