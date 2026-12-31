import { isMap, isScalar, isSeq, parseDocument } from 'yaml';
import { frontMatter } from './markdown';

export type PropertyType = 'Text' | 'Number' | 'Boolean' | 'Date' | 'Tags' | 'Relation';
export interface Property {
  key: string;
  type: PropertyType;
  value: string;
  start: number;
  end: number;
  editable: boolean;
  removeStart?: number;
}
const date = /^\d{4}-\d{2}-\d{2}$/;
const closing = /(?:---|\.\.\.)[ \t]*(?:\r?\n)?$/;
const message = 'Edit this YAML in Source view.';

export function properties(source: string, nested=false) {
  const header = frontMatter(source);
  const fields: Property[] = [];
  if (!header) return { fields, error: /^\uFEFF?---[ \t]*(?:\r?\n|$)/.test(source) ? message : '' };
  const offset = header.indexOf('\n') + 1;
  const yaml = header.slice(offset).replace(closing, '');
  try {
    const doc = parseDocument(yaml, { logLevel: 'silent', prettyErrors: false });
    if (doc.errors.length || doc.warnings.length || !isMap(doc.contents) || doc.contents.flow) return { fields, error: message };
    function collect(map:import('yaml').YAMLMap,prefix='',parentStart?:number){
    if(prefix.split('.').length>16)throw Error(message);
    for (const { key, value } of map.items) {
      if (!isScalar(key) || typeof key.value !== 'string') throw Error(message);
      const removeStart=map.items.length===1?parentStart:undefined;
      if(nested&&isMap(value)&&!value.anchor&&!value.tag&&!value.flow){
        const line=key.range?source.lastIndexOf('\n',offset+key.range[0]-1)+1:undefined;
        collect(value,prefix+key.value+'.',removeStart??line);continue;
      }
      const scalar = isScalar(value) ? value.value : undefined;
      const tags = isSeq(value) && value.items.every(v => isScalar(v) && typeof v.value === 'string')
        ? value.items.map(v => String((v as { value: string }).value)) : null;
      const type = typeof scalar==='string'&&/^\[\[[^\[\]\r\n]+\]\]$/.test(scalar)?'Relation':tags ? 'Tags' : typeof scalar === 'boolean' ? 'Boolean' : typeof scalar === 'number' ? 'Number'
        : typeof scalar === 'string' && isScalar(value) && value.type === 'PLAIN' && date.test(scalar) ? 'Date' : 'Text';
      const node = isScalar(value) || isSeq(value) ? value : null;
      const start = offset + (node?.range?.[0] ?? 0), end = offset + (node?.range?.[1] ?? 0);
      const editable = !!node?.range && key.value === key.value.trim() && !!key.value && !!key.range
        && !/[\r\n]/.test(source.slice(offset + key.range[0], start)) && !key.anchor && !key.tag && !node.anchor && !node.tag && !/[\r\n]/.test(source.slice(start, end))
        && (tags ? isSeq(value) && !!value.flow && value.items.every(v => isScalar(v) && !v.anchor && !v.tag) && tags.every(t => !t.includes(',')) : scalar != null && (type !== 'Number' || Number.isFinite(scalar)));
      fields.push({ ...(removeStart===undefined?{}:{removeStart}), key: prefix+key.value, type, value: type==='Relation'?String(scalar).slice(2,-2):tags ? tags.join(', ') : String(scalar ?? ''), start, end, editable });
    }
    }
    collect(doc.contents);
    if(new Set(fields.map(f=>f.key)).size!==fields.length)throw Error(message);
    return { fields, error: '' };
  } catch { return { fields: [], error: message }; }
}

export function setProperty(source: string, name: string, type: PropertyType, value: string, existing = false) {
  const key = name.trim();
  const { fields, error } = properties(source,true);
  if (error) throw new Error(error);
  if (!key || /[\r\n]/.test(key)) throw new Error('Enter a property name.');
  const item = fields.find(f => f.key === key);
  if (item && !existing) throw new Error('This property already exists.');
  if (existing && !item?.editable) throw new Error(message);
  let encoded = JSON.stringify(value);
  if (type === 'Number') {
    if (!value.trim() || !Number.isFinite(Number(value))) throw new Error('Enter a number.');
    encoded = String(Number(value));
  }
  if (type === 'Boolean') encoded = String(value === 'true');
  if (type === 'Date') {
    if (!date.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) throw new Error('Choose a valid date.');
    encoded = value;
  }
  if(type==='Relation'){
    if(!value.trim()||/[\[\]\n\r]/.test(value))throw Error('Enter a document name without brackets.');
    encoded=JSON.stringify('[['+value.trim()+']]');
  }
  if (type === 'Tags') encoded = JSON.stringify([...new Set(value.split(',').map(t => t.trim()).filter(Boolean))]);
  if (item) return source.slice(0, item.start) + encoded + source.slice(item.end);
  const nl = source.includes('\r\n') ? '\r\n' : '\n';
  const parts=key.split('.');
  if(parts.some(p=>!p.trim())||parts.length>16)throw Error('Enter a property path.');
  let line=parts.map((p,i)=>'  '.repeat(i)+JSON.stringify(p)+':'+(i===parts.length-1?' '+encoded:'')+nl).join('');
  const header = frontMatter(source);
  if (header) {
    const raw=header.slice(header.indexOf('\n')+1).replace(closing,'');
    let node:unknown=parseDocument(raw).contents;
    for(let i=0;i<parts.length;i++){
      if(!isMap(node)||node.flow||node.anchor||node.tag)throw Error(message);
      if(!node.has(parts[i])){
        if(i>0){
          const offset=header.indexOf('\n')+1+node.range![2];
          const indent=node.range![0]-raw.lastIndexOf('\n',node.range![0]-1)-1;
          line=parts.slice(i).map((p,j)=>' '.repeat(indent+j*2)+JSON.stringify(p)+':'+(j+i===parts.length-1?' '+encoded:'')+nl).join('');
          const result=source.slice(0,offset)+line+source.slice(offset);
          if(!properties(result,true).fields.some(f=>f.key===key))throw Error(message);
          return result;
        }
        break;
      }
      if(i===parts.length-1)throw Error('This property already exists.');
      node=node.get(parts[i],true);
    }
    const pos = header.search(closing);
    if (pos < 1) throw new Error(message);
    return source.slice(0, pos) + line + source.slice(pos);
  }
  const bom = source.startsWith('\uFEFF') ? '\uFEFF' : '';
  return bom + '---' + nl + line + '---' + nl + source.slice(bom.length);
}

export function removeProperty(source: string, key: string) {
  const item = properties(source,true).fields.find(f => f.key === key);
  if (!item?.editable) throw new Error(message);
  const line = source.lastIndexOf('\n', item.start - 1) + 1;
  const start=item.removeStart??line;
  if(source.slice(start,line).includes('#'))throw new Error('Remove this property in Source view to preserve YAML comments.');
  const end = source.indexOf('\n', item.end) + 1;
  const header = frontMatter(source);
  if (!end || end > header.length) throw new Error(message);
  const rest = header.slice(0, start) + header.slice(end);
  const content = rest.slice(rest.indexOf('\n') + 1).replace(closing, '');
  if (!content.trim()) return (source.startsWith('\uFEFF') ? '\uFEFF' : '') + source.slice(header.length);
  if (!frontMatter(rest)) throw new Error('Remove the last property in Source view to preserve YAML comments.');
  return rest + source.slice(header.length);
}
