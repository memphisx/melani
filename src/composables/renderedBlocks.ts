import type { Node } from '@milkdown/kit/prose/model';
import { Decoration } from '@milkdown/kit/prose/view';

let counter = 0;
async function render(target: HTMLElement, source: string, kind: string) {
  try {
    if (source.length > 12000) throw new Error();
    if (kind === 'mermaid') {
      if (/%%\s*\{|^\s*---|<|(?:https?|data):/im.test(source.replaceAll('<-',''))) throw new Error();
      const {default: mermaid} = await import('mermaid');
      if (!target.isConnected) return;
      mermaid.initialize({ startOnLoad:false, securityLevel:'strict', suppressErrorRendering:true, htmlLabels:false });
      const {svg} = await mermaid.render('melaniGraph'+ ++counter,source);
      const image = new Image();
      image.alt = 'Mermaid diagram';
      image.style.maxWidth = '100%';
      image.src = 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
      target.replaceChildren(image);
    } else {
      const [{default:katex}] = await Promise.all([import('katex'),import('katex/dist/katex.min.css')]);
      katex.render(source,target,{displayMode:kind !== 'inline',trust:false,maxExpand:500,maxSize:20});
    }
  } catch {
    target.textContent = kind === 'mermaid' ? 'Diagram preview unavailable' : 'Formula preview unavailable';
  }
}

export function renderedBlocks(doc: Node) {
  const widgets: Decoration[] = [];
  function add(pos:number, source:string, kind:string) {
    widgets.push(Decoration.widget(pos, () => {
      const target = document.createElement('span');
      target.className = 'mm-rendered';
      target.style.cssText = kind === 'inline' ? 'margin-inline-start:.5em' : 'display:block;overflow:auto;text-align:center';
      const timer = setTimeout(() => { if (target.isConnected) void render(target,source,kind); },180);
      target.addEventListener('discard',() => clearTimeout(timer));
      return target;
    }, {key:kind+':'+source,side:1,ignoreSelection:true,destroy:node => node.dispatchEvent(new Event('discard'))}));
  }
  doc.descendants((node,pos) => {
    if (node.type.name === 'code_block') {
      const lang = String(node.attrs.language).trim().toLowerCase();
      if (['mermaid','math','latex'].includes(lang)) add(pos+node.nodeSize,node.textContent,lang);
      return false;
    }
    if (!node.isText || node.marks.some(m => m.type.spec.code)) return;
    for (const match of node.text!.matchAll(/(?<![\\$])(\${1,2})(?![\s$])([^$\n]*?[^\s$])\1(?![\d$])/g)) {
      add(pos+match.index+match[0].length,match[2]!,match[1] === '$' ? 'inline' : 'math');
    }
  });
  return widgets;
}
