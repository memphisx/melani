import { initialPlayback } from './playback';
import { designMarker, graphic, graphicSource, readDesign } from './slideDesign';
import { notesMarker, slideSeparator } from './slides';
import { strFromU8, unzipSync } from 'fflate';

export const officeFile = /\.(docx|odt|pptx)$/i;
export const maxOfficeSize = 32 * 1024 * 1024;
const xmlLimit = 12 * 1024 * 1024;
const invalid = 'Choose an unencrypted DOCX, ODT or PPTX document.';
const children = (node: Element, tag: string) => Array.from(node.children).filter(c => c.localName === tag);
const child = (node: Element | undefined, tag: string) => node && children(node, tag)[0];
const all = (node: Document | Element, tag: string) => Array.from(node.getElementsByTagNameNS('*', tag));
const attr = (node: Element | undefined, key: string) =>
  node ? Array.from(node.attributes).find(a => a.localName === key)?.value ?? '' : '';
const val = (node: Element | undefined, tag: string) => attr(child(node, tag), 'val');
const escape = (s: string) => s.replace(/([\\`*_\[\]<>~])/g, '\\$1');
const heading = (level: number) => '#'.repeat(Math.max(1, Math.min(6, level || 1))) + ' ';

export function convertOffice(name: string, bytes: Uint8Array) {
  if (!officeFile.test(name) || bytes.length > maxOfficeSize) throw new Error(invalid);
  const deck = /\.pptx$/i.test(name);
  const word = /\.docx$/i.test(name);
  const main = word ? 'word/document.xml' : 'content.xml';
  const wanted = new Set(word
    ? [main, 'word/_rels/document.xml.rels', 'word/styles.xml', 'word/numbering.xml','word/footnotes.xml','word/endnotes.xml']
    : [main, 'styles.xml']);
  let total = 0, videoBytes = 0;
  const warnings = new Set<string>();
  const warn = (message: string) => { warnings.add(message); };
  const parts = unzipSync(bytes, { filter: file => {
    if (/^word\/(header|footer|comments)/.test(file.name) && file.originalSize > 0) {
      warn('Headers, footers and comments are omitted.');
    }
    if (deck && /^ppt\/media\/[^/]+\.(mp4|webm)$/i.test(file.name)) {
      videoBytes+=file.originalSize;
      if(videoBytes>maxOfficeSize) throw Error('Too much embedded video to preview.');
      if(file.originalSize>16*1024*1024) return false;
      return true;
    }
    if (deck) {
      if (!/^ppt\/(presentation\.xml|_rels\/presentation\.xml\.rels|slides\/(?:slide\d+\.xml|_rels\/slide\d+\.xml\.rels)|charts\/chart\d+\.xml|notesSlides\/notesSlide\d+\.xml|media\/[^/]+\.(?:jpe?g|png|gif))$/i.test(file.name)) return false;
    } else if (!wanted.has(file.name)) {
      const media = word ? /^word\/media\/[^/]+\.(png|gif|jpe?g)$/i : /^Pictures\/[^/]+\.(png|gif|jpe?g)$/i;
      if (!media.test(file.name)) return false;
    }
    total += file.originalSize;
    if (total > xmlLimit) throw new Error('The document is too large to preview.');
    return true;
  } });
  function xml(path: string) {
    const data = parts[path];
    if (!data) return;
    const text = strFromU8(data);
    if (/<!DOCTYPE/i.test(text)) throw new Error(invalid);
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error(invalid);
    return doc;
  }
  if (deck) return importSlides(xml, parts);
  const doc = xml(main);
  if (!doc) throw new Error(invalid);
  const body = child(doc.documentElement, 'body');
  const root = word ? body : child(body, 'text');
  if (!root) throw new Error(invalid);
  const orderedLists = new Set<string>();
  const styles = new Map<string, Element>();
  for (const source of [xml(word ? 'word/styles.xml' : 'styles.xml'), doc]) {
    if (!source) continue;
    for (const list of all(source, 'list-style')) {
      if (child(list, 'list-level-style-number')) orderedLists.add(attr(list, 'name'));
    }
    for (const style of all(source, 'style')) styles.set(attr(style, word ? 'styleId' : 'name'), style);
  }
  function chain(id:string){
    const result:Element[]=[];
    for(let i=0;i<16&&id;i++){
      const style=styles.get(id);
      if(!style||result.includes(style))break;
      result.push(style);
      id=word?val(style,'basedOn'):attr(style,'parent-style-name');
    }
    return result;
  }
  const noteParts=new Map<string,Element>(),usedNotes=new Map<string,string>();
  for(const kind of ['footnote','endnote']){
    const notes=word&&xml('word/'+kind+'s.xml');
    if(notes)for(const note of all(notes,kind)){
      const id=attr(note,'id');
      if(/^\d+$/.test(id)&&!attr(note,'type'))noteParts.set(kind+id,note);
    }
  }
  const links = new Map<string, string>();
  const rels = xml('word/_rels/document.xml.rels');
  const pictures = new Map<string, string>();
  if (rels) for (const rel of all(rels, 'Relationship')) {
    const target = attr(rel, 'Target');
    links.set(attr(rel, 'Id'), target);
    if (attr(rel, 'TargetMode') === 'External' || !attr(rel, 'Type').endsWith('/image')) continue;
    const path = target.startsWith('/') ? target.slice(1) : 'word/' + target.replace(/^\.\//, '');
    if (/^word\/media\/[^/]+$/i.test(path)) pictures.set(attr(rel, 'Id'), path);
  }
  let imageBytes = 0;
  const numbers = xml('word/numbering.xml');
  const formats = new Map<string, Element>();
  if (numbers) {
    const abstract = new Map(all(numbers, 'abstractNum').map(e => [attr(e, 'abstractNumId'), e]));
    for (const num of all(numbers, 'num')) {
      const definition = abstract.get(val(num, 'abstractNumId'));
      if (definition) formats.set(attr(num, 'numId'), definition);
    }
  }

  function inline(node: Element): string {
    const inside = () => Array.from(node.childNodes, c => c.nodeType === 1 ? inline(c as Element)
      : !word && c.nodeType === 3 ? escape(c.textContent ?? '') : '').join('');
    switch (node.localName) {
      case 't': return escape(node.textContent ?? '');
      case 'tab': return '\t';
      case 's': return ' '.repeat(Math.min(256, Math.max(1, Number(attr(node, 'c')) || 1)));
      case 'br': case 'cr': case 'line-break':
        return attr(node, 'type') === 'page' ? '\n\n<!-- pagebreak -->\n\n' : '  \n';
      case 'drawing': case 'pict': case 'frame': case 'image': case 'object': {
        const alt = (attr(all(node, 'docPr')[0], 'descr') || child(node, 'title')?.textContent || attr(node, 'name') || 'Image')
          .replace(/[\r\n]+/g, ' ');
        const href = attr(node.localName === 'image' ? node : child(node, 'image'), 'href').replace(/^\.\//, '');
        const file = word ? pictures.get(attr(all(node, 'blip')[0], 'embed')) : /^Pictures\/[^/]+$/i.test(href) ? href : undefined;
        const data = file ? parts[file] : undefined;
        if (file && data?.length) {
          imageBytes += data.length;
          if (imageBytes > xmlLimit) throw new Error('Too much embedded image data to preview.');
          return embeddedImage(file, data, alt);
        }
        warn('Images and embedded objects without supported local data are replaced with labels.');
        return escape('[' + alt + ']');
      }
      case 'footnoteReference': case 'endnoteReference': case 'note': {
        const key=node.localName==='note'?'note'+(attr(node,'id')||usedNotes.size+1):node.localName.replace('Reference','')+attr(node,'id');
        const body=word?noteParts.get(key):child(node,'note-body');
        if(!body||!/^[-a-zA-Z0-9_]+$/.test(key)){warn('Some notes could not be imported.');return '';}
        if(!usedNotes.has(key)){
          usedNotes.set(key,'');
          const text=children(body,'p').map(p=>p.textContent?.trim()).filter(Boolean).join(' ');
          usedNotes.set(key,escape(text));
        }
        return '[^'+key+']';
      }
      case 'del': case 'moveFrom': case 'annotation':
        warn('Deleted text, annotations and embedded notes are omitted.');
        return '';
      case 'pPr': case 'rPr': case 'instrText': return '';
      case 'hyperlink': case 'a': {
        const url = word ? links.get(attr(node, 'id')) : attr(node, 'href');
        const label = inside();
        if (url && /^(https?:\/\/|mailto:)/i.test(url) && !/[\s<>]/.test(url)) return '[' + label + '](<' + url + '>)';
        warn('Local or unsupported links are kept as plain text.');
        return label;
      }
      case 'r': case 'span': {
        const style = word ? child(node, 'rPr') : child(styles.get(attr(node, 'style-name')), 'text-properties');
        const runStyles=word?[style,...chain(val(style,'rStyle')).map(s=>child(s,'rPr'))]:chain(attr(node,'style-name')).map(s=>child(s,'text-properties'));
        const on=(tag:string)=>{
          const first=runStyles.find(s=>child(s,tag));
          return !!first&&!['0','false','off'].includes(val(first,tag));
        };
        const inherited=(name:string)=>runStyles.map(s=>attr(s,name)).find(Boolean);
        const bold = word ? on('b') : inherited('font-weight') === 'bold';
        const italic = word ? on('i') : inherited('font-style') === 'italic';
        const strike = word ? on('strike') : inherited('text-line-through-style') === 'solid';
        if ((word && val(style,'rStyle')==='MelaniInlineCode') || (!word && attr(node,'style-name')==='C')) {
          const text=all(node,'t').map(t=>t.textContent).join('') || node.textContent || '';
          if (text && !/[\r\n]/.test(text)) {
            const fence='`'.repeat(1+(text.match(/`+/g)??[]).reduce((max,run)=>Math.max(max,run.length),0));
            const pad=/^`|`$/.test(text)?' ':'';
            return fence+pad+text+pad+fence;
          }
        }
        const mark = (bold ? '**' : '') + (italic ? '*' : '');
        const outer = strike ? '~~' : '';
        const value = inside();
        if (!value.trim() || (!mark && !outer)) return value;
        return value.replace(/^(\s*)([\s\S]*?)(\s*)$/, (_, before, text, after) => before + outer + mark + text + mark + outer + after);
      }
      default: return inside();
    }
  }

  const counters = new Map<string, number>();
  function paragraph(node: Element) {
    const props = child(node, 'pPr');
    const id = word ? val(props, 'pStyle') : attr(node, 'style-name');
    const style = styles.get(id);
    const names=chain(id).map(s=>word?val(s,'name')||attr(s,'styleId'):attr(s,'name'));
    const title=names.find(n=>/^(?:heading|Heading_20_)\s*[1-6]$|quote/i.test(n))||names[0]||id;
    const value = inline(node);
    if (id === 'PageBreak') return '<!-- pagebreak -->';
    if (id === 'HR') return '---';
    const level = /^(?:heading|Heading_20_)\s*([1-6])$/i.exec(title)?.[1];
    if (node.localName === 'h' || level) return heading(Number(level || attr(node, 'outline-level'))) + value;
    const list = child(props, 'numPr') ?? child(child(style, 'pPr'), 'numPr');
    const task = /^([☑☐])\s*/.exec(value);
    if (task) return '- [' + (task[1] === '☑' ? 'x' : ' ') + '] ' + value.slice(task[0].length);
    if (list && val(list, 'numId') !== '0') {
      const numId = val(list, 'numId');
      const depth = val(list, 'ilvl') || '0';
      const fmt = formats.get(numId);
      const rule = fmt && children(fmt, 'lvl').find(l => attr(l, 'ilvl') === depth);
      const key = numId + ':' + depth;
      const count = counters.get(key) ?? (Number(val(rule, 'start')) || 1);
      counters.set(key, count + 1);
      const marker = rule && val(rule, 'numFmt') !== 'bullet' ? count + '. ' : '- ';
      return '    '.repeat(Math.min(8, Math.max(0, Number(depth) || 0))) + marker + value;
    }
    if (/quote/i.test(title) || child(child(props, 'pBdr'), 'left')) return '> ' + value;
    return value.replace(/^(#{1,6}|[-+])(?=\s)/, '\\$1').replace(/^(\d+)([.)])(?=\s)/, '$1\\$2');
  }

  function table(node: Element) {
    const rows = word ? children(node, 'tr') : all(node, 'table-row');
    const values:string[][]=[],rules:string[]=[];
    let size=0,characters=0;
    const repeat=(s:string)=>{
      const n=Number(s||1);
      if(!Number.isInteger(n)||n<1||n>10000)throw Error('The table is too large to preview.');
      return n;
    };
    for(const row of rows){
      const line:string[]=[];
      for(const cell of Array.from(row.children).filter(c=>word?c.localName==='tc':['table-cell','covered-table-cell'].includes(c.localName))){
        const span=word?repeat(val(child(cell,'tcPr'),'gridSpan')):1;
        const count=word?1:repeat(attr(cell,'number-columns-repeated'));
        if(span>1||child(child(cell,'tcPr'),'vMerge')||attr(cell,'number-columns-spanned')||attr(cell,'number-rows-spanned'))
          warn('Merged cells become text followed by empty cells in Markdown.');
        const text=children(cell,'p').map(inline).join(' ').replace(/\n/g,' ').replace(/\|/g,'\\|');
        const para=child(cell,'p');
        const alignment=word?val(child(para,'pPr'),'jc'):attr(para,'style-name').split('_').at(-1);
        if(line.length+count*span>10000)throw Error('The table is too large to preview.');
        for(let i=0;i<count;i++)for(let j=0;j<span;j++){
          line.push(j?'':text);
          if(!values.length)rules.push(alignment==='center'?':---:':alignment==='right'||alignment==='end'?'---:':'---');
        }
      }
      size=Math.max(size,line.length);
      const copies=word?1:repeat(attr(row,'number-rows-repeated'));
      characters+=line.reduce((n,v)=>n+v.length,0)*copies;
      if((values.length+copies)*Math.max(1,size)>100000||characters>xmlLimit)throw Error('The table is too large to preview.');
      for(let i=0;i<copies;i++)values.push(line);
    }
    if(!size)return '';
    while(rules.length<size)rules.push('---');
    const lines=values.map(row=>'| '+Array.from({length:size},(_,i)=>row[i]??'').join(' | ')+' |');
    lines.splice(1,0,'| '+rules.join(' | ')+' |');
    return lines.join('\n');
  }

  function blocks(parent: Element): string {
    const nodes=Array.from(parent.children);
    const isCode=(node:Element)=>node.localName==='p' && (word ? val(child(node,'pPr'),'pStyle')==='MelaniCodeBlock' : attr(node,'style-name')==='Code');
    return nodes.map((node,i) => {
      if(isCode(node)){
        if(!word && i && isCode(nodes[i-1]!))return '';
        const lines:string[]=[];
        for(let j=i;j<nodes.length && isCode(nodes[j]!);j++){
          const raw=(el:Node):string=>{
            if(el.nodeType===3)return el.textContent ?? '';
            const e=el as Element;
            if(e.localName==='br'||e.localName==='line-break')return '\n';
            if(e.localName==='tab'||e.localName==='s')return inline(e);
            if(word && e.localName==='t')return e.textContent ?? '';
            return Array.from(e.childNodes).map(raw).join('');
          };
          lines.push(raw(nodes[j]!));
          if(word)break;
        }
        const source=lines.join('\n');
        const fence='~'.repeat(1+(source.match(/~+/g)??[]).reduce((max,row)=>Math.max(max,row.length),2));
        return fence+'\n'+source+'\n'+fence;
      }
      switch (node.localName) {
        case 'p': case 'h': return paragraph(node);
        case 'table': case 'tbl': return table(node);
        case 'list': {
          const style = attr(node, 'style-name');
          const ordered = orderedLists.has(style);
          let count = 1;
          return children(node, 'list-item').map(item => {
            count = Number(attr(item, 'start-value')) || count;
            const value = blocks(item).replace(/\n/g, '\n    ');
            if (/^- \[[x ]\] /.test(value)) return value;
            return (ordered ? count++ + '. ' : '- ') + value;
          }).join('\n');
        }
        case 'section': case 'sdt': case 'sdtContent': return blocks(node);
        case 'sectPr': case 'sequence-decls': case 'bookmarkStart': case 'bookmarkEnd': return '';
        default: warn('Some document elements could not be converted.'); return '';
      }
    }).filter(Boolean).join('\n\n');
  }
  const bodyText=blocks(root).trimEnd();
  const markdown=[bodyText,...[...usedNotes].map(([id,text])=>'[^'+id+']: '+text)].join('\n\n');
  if (!markdown.trim()) throw new Error('No readable document text was found.');
  return { markdown, warnings: [...warnings] };
}

function embeddedImage(file: string, data: Uint8Array, alt: string) {
  let raw = '';
  for (let i = 0; i < data.length; i += 8192) raw += String.fromCharCode(...data.subarray(i, i + 8192));
  const type = file.split('.').pop()!.toLowerCase().replace('jpg', 'jpeg');
  return '![' + escape(alt) + '](data:image/' + type + ';base64,' + btoa(raw) + ')';
}

function importSlides(xml: (path: string) => Document | undefined, parts: Record<string, Uint8Array>) {
  const presentation = xml('ppt/presentation.xml');
  if (!presentation) throw new Error(invalid);
  const warnings = new Set(['Melani designs are recognised. Other themes, transitions, animations and embedded objects may be lost.']);
  const relNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  function relationships(path: string) {
    const slash = path.lastIndexOf('/') + 1;
    const rels = xml(path.slice(0, slash) + '_rels/' + path.slice(slash) + '.rels');
    const targets = new Map<string, string>();
    if (rels) for (const rel of all(rels, 'Relationship')) {
      if (attr(rel, 'TargetMode') === 'External') continue;
      const url = new URL(attr(rel, 'Target'), 'https://package.invalid/' + path);
      if (url.origin === 'https://package.invalid') targets.set(attr(rel, 'Id'), url.pathname.slice(1));
    }
    return targets;
  }
  function shapeText(shape: Element) {
    return all(shape, 'p').map(p => {
      const prefix = all(p, 'buChar').length || all(p, 'buAutoNum').length ? '- ' : '';
      return prefix + all(p, 't').map(t => t.textContent).join('');
    }).join('\n').trim();
  }
  const targets = relationships('ppt/presentation.xml');
  let imageBytes = 0, decodedVideoBytes=0;
  const slides = all(presentation, 'sldId').map(id => {
    const path = targets.get(id.getAttributeNS(relNS, 'id') ?? '');
    if (!path || !/^ppt\/slides\/slide\d+\.xml$/.test(path)) throw new Error(invalid);
    const slide = xml(path);
    if (!slide) throw new Error(invalid);
    const rels = relationships(path);
    const content: string[] = [];
    let marker = '';
    let title = '';
    for (const shape of all(slide, 'sp')) {
      const type = attr(all(shape, 'ph')[0], 'type');
      if (['dt', 'ftr', 'sldNum'].includes(type)) continue;
      const name = attr(all(shape, 'cNvPr')[0], 'name');
      if (name.startsWith('Melani: ')) {
        const design = readDesign('<!-- design: ' + name.slice(8) + ' -->');
        if (design && (design.theme !== 'Paper' || design.layout !== 'Standard')) marker = designMarker(design.theme, design.layout);
      }
      const text = shapeText(shape);
      if (!text) continue;
      if (!title && (['title', 'ctrTitle'].includes(type) || /^Title( |$)/i.test(name))) title = '# ' + escape(text);
      else content.push(escape(text).replace(/^---$/gm, '\\---'));
    }
    for(const chart of all(slide,'chart')){
      const rel=chart.getAttributeNS(relNS,'id');
      const file=rel && rels.get(rel);
      const part=file && /^ppt\/charts\/chart\d+\.xml$/.test(file) && xml(file);
      const series=part && all(part,'barChart').flatMap(b=>all(b,'ser'));
      let imported=false;
      if(series && series.length===1){
        const points=(kind:string)=>{
          const container=child(series[0],kind);
          return new Map((container ? all(container,'pt') : []).map(pt=>[attr(pt,'idx'),child(pt,'v')?.textContent ?? '']));
        };
        const values=points('val'), labels=points('cat');
        const rows=[...labels].map(([key,label])=>label.replace(/[\r\n]/g,' ')+': '+(values.get(key)??''));
        const data=graphic('bars',rows.join('\n'));
        if(data){content.push(graphicSource(data));imported=true;}
      }
      if(!imported&&part){
        const lines=all(part,'ser').slice(0,32).flatMap((ser,i)=>{
          const points=(key:string)=>new Map((child(ser,key)?all(child(ser,key)!,'pt'):[]).map(pt=>[attr(pt,'idx'),child(pt,'v')?.textContent??'']));
          const categories=points('cat'),values=points('val');
          const name=child(ser,'tx')?.textContent?.trim()||'Series '+(i+1);
          const clean=(text:string)=>escape(text.replace(/[\r\n]+/g,' ')).replaceAll('|','\\|');
          return [...values].slice(0,500).map(([key,value])=>'| '+clean(name)+' | '+clean(categories.get(key)??key)+' | '+clean(value)+' |');
        });
        if(lines.length){content.push(['| Series | Category | Value |','| --- | --- | ---: |',...lines].join('\n'));imported=true;warnings.add('Complex charts use a data table of up to 32 series and 500 points each.');}
      }
      if(!imported)warnings.add('Some chart data could not be represented as Markdown bars.');
    }
    let playback='';
    for (const picture of all(slide, 'pic')) {
      const clip=all(picture,'videoFile')[0];
      if(clip){
        const file=rels.get(clip.getAttributeNS(relNS,'link')??'');
        const data=file && parts[file];
        if(!playback && file && data && /^ppt\/media\/[^/]+\.(mp4|webm)$/i.test(file)){
          decodedVideoBytes+=data.length;
          if(decodedVideoBytes>maxOfficeSize) throw Error('Too much embedded video to preview.');
          let raw='';
          for(let i=0;i<data.length;i+=8192)raw+=String.fromCharCode(...data.subarray(i,i+8192));
          const video='data:video/'+file.split('.').pop()!.toLowerCase()+';base64,'+btoa(raw);
          playback='<!-- playback: '+JSON.stringify({...initialPlayback(),video})+' -->';
          continue;
        }
        warnings.add('Only one embedded MP4 or WebM up to 16 MiB per slide can be imported.');
      }
      const props = all(picture, 'cNvPr')[0];
      if (attr(props, 'name') === 'Melani graphic') {
        try {
          const match = /^~~~(bars|flow|lines|columns)\n([\s\S]+)\n~~~$/.exec(decodeURIComponent(attr(props, 'descr')));
          const diagram = match && graphic(match[1]!, match[2]!);
          if (diagram && !diagram.rows.some(line => /^~{3,}$/.test(line))) {
            content.push(graphicSource(diagram));
            continue;
          }
        } catch { /* Fall back to the embedded picture. */ }
      }
      const embed = all(picture, 'blip')[0]?.getAttributeNS(relNS, 'embed');
      const file = embed && rels.get(embed);
      const data = file ? parts[file] : undefined;
      if (!file || !data || !/^ppt\/media\/.+\.(png|gif|jpe?g)$/i.test(file)) {
        warnings.add('Unsupported or linked images were omitted.');
        continue;
      }
      imageBytes += data.length;
      if (imageBytes > xmlLimit) throw new Error('Too much embedded image data to preview.');
      content.push(embeddedImage(file, data, 'Slide image'));
    }
    const notesPath = [...rels.values()].find(p => /^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(p));
    const notes = notesPath && xml(notesPath);
    if (notes) {
      const body = all(notes, 'sp').filter(s => attr(all(s, 'ph')[0], 'type') === 'body')
        .map(shapeText).filter(Boolean).join('\n');
      if (body) content.push(notesMarker + '\n\n' + body.replace(/^---$/gm, '\\---').replace(/<!-- slide -->/g, '&lt;!-- slide --&gt;'));
    }
    return [marker, playback, title, ...content].filter(Boolean).join('\n\n');
  });
  if (!slides.some(Boolean)) throw new Error('No readable slides were found.');
  return { markdown: slides.join(slideSeparator), warnings: [...warnings] };
}
