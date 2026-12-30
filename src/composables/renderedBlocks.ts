import type { Node } from '@milkdown/kit/prose/model';
import { Decoration } from '@milkdown/kit/prose/view';

import { formulaPattern, renderVisual } from '@/services/visuals';

export function renderedBlocks(doc: Node) {
  const widgets: Decoration[] = [];
  function add(pos:number, source:string, kind:string) {
    widgets.push(Decoration.widget(pos, () => {
      const target = document.createElement('span');
      target.className = 'mm-rendered';
      target.style.cssText = kind === 'inline' ? 'margin-inline-start:.5em' : 'display:block;overflow:auto;text-align:center';
      const timer = setTimeout(() => { if (target.isConnected) void renderVisual(target,source,kind); },180);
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
    for (const match of node.text!.matchAll(formulaPattern)) {
      add(pos+match.index+match[0].length,match[2]!,match[1] === '$' ? 'inline' : 'math');
    }
  });
  return widgets;
}
