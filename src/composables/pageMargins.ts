import { watch, onBeforeUnmount, type Ref } from 'vue';
import { useSettingsStore } from '@/stores/settings';
import { documentStyle } from '@/services/documentStyle';
import { PAPER } from '@/services/export';

let sheetNumber = 0;

// Leave the editable DOM untouched. Generated spacers are CSS-only and never enter Markdown.
export function usePageMargins(host: Ref<HTMLElement | undefined>, text: () => string) {
  const settings = useSettingsStore();
  const id = 'mm-sheet-' + ++sheetNumber;
  const style = document.createElement('style');
  const overlay = document.createElement('div');
  overlay.className = 'mm-page-decoration';
  overlay.setAttribute('aria-hidden', 'true');
  let frame = 0;
  const schedule = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(layout);
  };
  const observer = new ResizeObserver(schedule);
  function layout() {
    const sheet = host.value;
    const editor = sheet?.querySelector<HTMLElement>('.ProseMirror');
    if (!sheet || !editor) return;
    const s = settings.s,
      custom = documentStyle(s.customStyle ? s.documentStyle : undefined);
    style.textContent = '';
    overlay.remove();
    sheet.style.removeProperty('--mm-sheets');
    if (s.pageLayout !== 'page' || s.typewriter || !custom || !(custom.header || custom.footer || custom.pageNumbers))
      return;
    const paper = PAPER[s.paperSize];
    const height = Math.round((paper.px * parseFloat(paper.h)) / parseFloat(paper.w));
    const margin = Math.max(22, parseFloat(getComputedStyle(sheet).paddingTop));
    const origin = sheet.getBoundingClientRect().top;
    const boxes = Array.from(editor.children, (el) => ({
      box: el.getBoundingClientRect(),
      manual: el.textContent?.trim() === '<!-- pagebreak -->',
    }));
    const sections: { top: number; end: number }[] = [];
    let top = 0,
      end = height,
      shift = 0,
      manual = false;
    const rules: string[] = [];
    boxes.forEach(({ box, manual: breakHere }, i) => {
      const y = box.top - origin + shift;
      if (i > 0 && (manual || y + box.height > end - margin)) {
        sections.push({ top, end });
        top = end + 18;
        end = top + height;
        const extra = Math.max(0, top + margin - y);
        shift += extra;
        rules.push(
          '#' +
            id +
            ' .ProseMirror > :nth-child(' +
            (i + 1) +
            '){margin-top:' +
            (parseFloat(getComputedStyle(editor.children[i]!).marginTop) + extra) +
            'px!important}',
        );
      }
      // Keep a tall table or long paragraph whole, with its footer below it.
      end = Math.max(end, box.bottom - origin + shift + margin);
      manual = breakHere;
    });
    sections.push({ top, end });
    sheet.id = id;
    sheet.style.setProperty('--mm-sheets', Math.ceil(end) + 'px');
    style.textContent = rules.join('\n');
    document.head.append(style);
    overlay.replaceChildren();
    for (const [i, section] of sections.entries()) {
      function line(kind: string, y: number, value: string) {
        const el = document.createElement('div');
        el.className = 'mm-page-' + kind;
        el.style.top = y + 'px';
        el.textContent = value;
        overlay.append(el);
      }
      if (i) line('gap', section.top - 18, '');
      if (custom.header) line('head', section.top + margin / 2 - 9, custom.header);
      if (custom.footer) line('foot', section.end - margin / 2 - 9, custom.footer);
      if (custom.pageNumbers) line('number', section.end - margin / 2 - 9, String(i + 1));
    }
    sheet.append(overlay);
  }
  function ready() {
    const sheet = host.value;
    if (!sheet) return;
    observer.observe(sheet);
    const editor = sheet.querySelector('.ProseMirror');
    if (editor) observer.observe(editor);
    schedule();
  }
  watch(
    [
      text,
      () => settings.s.documentStyle,
      () => settings.s.paperSize,
      () => settings.s.pageLayout,
      () => settings.s.typewriter,
      () => settings.s.customStyle,
    ],
    schedule,
    { deep: true, flush: 'post' },
  );
  onBeforeUnmount(() => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    style.remove();
    overlay.remove();
  });
  return ready;
}
