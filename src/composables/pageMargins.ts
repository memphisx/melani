import { watch, onBeforeUnmount, type Ref } from 'vue';
import { useSettingsStore } from '@/stores/settings';
import { documentStyle } from '@/services/documentStyle';
import {readSection,type LayoutSection} from '@/services/sections';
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
    if (s.pageLayout !== 'page' || s.typewriter)
      return;
    const paper = PAPER[s.paperSize];
    const height = Math.round((paper.px * parseFloat(paper.h)) / parseFloat(paper.w));
    const running=!!(custom?.header||custom?.footer||custom?.pageNumbers);
    if(!running&&!text().includes('<!--')&&editor.offsetHeight<height-2*parseFloat(getComputedStyle(sheet).paddingTop))return;
    sheet.id=id;
    const rules:string[]=[];
    const nodes=Array.from(editor.children);
    const controls=nodes.map((el,i)=>{
      if(el.tagName!=='P'&&!el.matches('[data-type=html]'))return;
      const token=el.matches('[data-type=html]')?el:el.querySelector('[data-type=html]');
      const raw=token?.getAttribute('data-value')?.trim();
      if(!raw||el.textContent?.trim()!==raw)return;
      const section=readSection(raw);
      if(!section&&!/^<!--\s*pagebreak\s*-->$/i.test(raw)&&!raw.startsWith('<!-- playback: '))return;
      rules.push('#'+id+' .ProseMirror > :nth-child('+(i+1)+'){height:1px;overflow:hidden;margin:0!important;font-size:0;line-height:0}');
      return {section,breakHere:!raw.startsWith('<!-- playback: ')};
    });
    sheet.style.setProperty('--mm-sheets',height+'px');
    style.textContent=rules.join('\n');
    document.head.append(style);
    const margin=Math.max(22,parseFloat(getComputedStyle(sheet).paddingTop));
    const origin=sheet.getBoundingClientRect().top;
    const boxes=nodes.map(el=>el.getBoundingClientRect());
    let layout:LayoutSection|undefined,pending:LayoutSection|undefined;
    const sections:{top:number;end:number;layout:LayoutSection|undefined}[]=[];
    let top=0,end=height,shift=0,manual=false,hasContent=false;
    boxes.forEach((box,i)=>{
      const control=controls[i];
      if(control){
        manual ||= control.breakHere;
        if(control.section)pending=control.section;
        return;
      }
      const y=box.top-origin+shift;
      const following=boxes[i+1];
      const keepHeading=/^H[1-6]$/.test(nodes[i]!.tagName)&&following&&!controls[i+1]
        ?Math.min(following.bottom-box.bottom,80):0;
      if(hasContent&&(manual||y+box.height+keepHeading>end-margin)){
        sections.push({top,end,layout});
        top=end+18;
        layout=pending??layout;
        end=top+(layout?.landscape?Math.round(paper.px*paper.px/height):height);
        const extra=Math.max(0,top+margin-y);
        shift+=extra;
        const before=parseFloat(getComputedStyle(nodes[i]!).marginTop);
        const after=parseFloat(getComputedStyle(nodes[i-1]!).marginBottom);
        rules.push('#'+id+' .ProseMirror > :nth-child('+(i+1)+'){margin-top:'+(Math.max(before,after)+extra)+'px!important}');
      }else if(!hasContent&&pending){
        layout=pending;
        if(layout.landscape)end=Math.round(paper.px*paper.px/height);
      }
      pending=undefined;manual=false;hasContent=true;
      end=Math.max(end,box.bottom-origin+shift+margin);
    });
    sections.push({top,end,layout});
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
      const header=section.layout?.header||custom?.header,footer=section.layout?.footer||custom?.footer;
      if (header) line('head', section.top + margin / 2 - 9, header);
      if (footer) line('foot', section.end - margin / 2 - 9, footer);
      if (custom?.pageNumbers) line('number', section.end - margin / 2 - 9, String(i + 1));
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
