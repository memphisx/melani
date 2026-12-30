export const formulaPattern = /(?<![\\$])(\${1,2})(?![\s$])([^$\n]*?[^\s$])\1(?![\d$])/g;
let counter = 0;
export async function renderVisual(target: HTMLElement, source: string, kind: string) {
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
