import type { Nodes } from 'mdast';
import { parseMarkdown } from './markdown';
import { imageMarkdown } from './images';
import { renderVisual, formulaPattern } from './visuals';

interface Visual { start:number; end:number; source:string; kind:string }
export function visuals(markdown:string) {
  const found:Visual[] = [];
  function visit(n:Nodes) {
    if (n.type === 'link' || n.type === 'image' || n.type === 'linkReference') return;
    if ('children' in n) n.children.forEach(visit);
    const start = n.position?.start.offset, end = n.position?.end.offset;
    if (start === undefined || end === undefined) return;
    if (n.type === 'code' && n.lang && /^(math|latex|mermaid)$/i.test(n.lang)) {
      found.push({start,end,source:n.value,kind:n.lang.toLowerCase()});
    }
    if (n.type === 'text') for (const m of markdown.slice(start,end).matchAll(formulaPattern)) {
      found.push({start:start+m.index,end:start+m.index+m[0].length,source:m[2]!,kind:m[1] === '$' ? 'inline' : 'math'});
    }
  }
  visit(parseMarkdown(markdown));
  return found;
}

async function raster(v:Visual) {
  const node = document.createElement('div');
  node.style.cssText = 'position:fixed;top:0;left:-20000px;width:max-content;background:white;color:#111;font-size:16px;padding:4px';
  node.setAttribute('aria-hidden','true');
  document.body.append(node);
  try {
    await renderVisual(node,v.source,v.kind);
    const img = node.querySelector('img');
    if (img) {
      await img.decode();
      const canvas = document.createElement('canvas');
      const scale = Math.min(2,1800/Math.max(img.naturalWidth,img.naturalHeight));
      canvas.width = Math.ceil(img.naturalWidth*scale);
      canvas.height = Math.ceil(img.naturalHeight*scale);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = 'white';
      ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(img,0,0,canvas.width,canvas.height);
      return canvas.toDataURL();
    }
    if (!node.querySelector('.katex') || node.scrollWidth > 4096 || node.scrollHeight > 4096) throw new Error();
    const { toPng } = await import('html-to-image');
    await document.fonts.ready;
    return await toPng(node,{preferredFontFormat:'woff2',pixelRatio:1,style:{position:'static',left:'0'}});
  } finally { node.remove(); }
}

// Preserve original offsets, including front matter, CRLF and fenced source examples.
export async function publishVisuals(markdown:string) {
  const chunks:string[] = [];
  let offset=0, skipped=0;
  for (const v of visuals(markdown)) {
    chunks.push(markdown.slice(offset,v.start));
    try {
      const data = await raster(v);
      if (!data.startsWith('data:image/png;base64,')) throw new Error();
      chunks.push(imageMarkdown(data,v.kind === 'mermaid' ? 'Mermaid diagram' : v.source.replace(/\s+/g,' '),
        {width:100,align:v.kind === 'inline' ? 'inline' : 'center',title:'',caption:''}));
    } catch { skipped++; chunks.push(markdown.slice(v.start,v.end)); }
    offset = v.end;
  }
  chunks.push(markdown.slice(offset));
  return { content:chunks.join(''), skipped };
}
