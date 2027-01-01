import {properties} from './properties';
import { operations,type Operation } from './transforms';
import { checklist } from './markdown';
import { writingStats } from './writing';

export interface DraftCommand { id:string; label:string; template:string; steps?:Operation[]; wasm?:string; output?:'draft'|'report'|'append'|'replace'|'export'|'workspace'; input?:'file'; extension?:'txt'|'json'|'csv'|'md' }
export interface CommandPack { format:'melani-commands-1'; id:string; name:string; commands:DraftCommand[] }
export interface InstalledPack { pack:CommandPack; enabled:boolean; grants?:string[] }
export const packKey = 'melani.commands.v1';
export const commandId = (pack:CommandPack, command:DraftCommand) => ['extension',pack.id,command.id].join(':');
const tokens = ['date','name','selection','document','outline','tasks','words','properties'];
function fields(value:unknown,keys:string[]) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !keys.includes(key))) {
    throw new Error('Unexpected command pack fields.');
  }
}
function title(v:unknown) {
  return typeof v === 'string' && !!v.trim() && v.length <= 64 && !/[\x00-\x1f]/.test(v);
}
function id(v:unknown) { return typeof v === 'string' && /^[a-z][a-z0-9-]{0,47}$/.test(v); }
export function parsePack(source:string): CommandPack {
  if (source.length > 65536) throw new Error('Command pack too large.');
  const pack = JSON.parse(source) as CommandPack;
  fields(pack,['format','id','name','commands']);
  if (pack.format !== 'melani-commands-1' || !id(pack.id) || !title(pack.name) ||
    !Array.isArray(pack.commands) || !pack.commands.length || pack.commands.length > 20) throw new Error('Invalid command pack.');
  const seen = new Set<string>();
  for (const cmd of pack.commands) {
    fields(cmd,['id','label','template','steps','wasm','output','input','extension']);
    if(cmd.output!==undefined && !['draft','report','append','replace','export','workspace'].includes(cmd.output))throw Error('Unknown command output.');
    if(cmd.input!==undefined && (cmd.input!=='file'||(cmd.output && cmd.output!=='draft')||String(cmd.template).includes('{{selection}}')))throw Error('File imports must create drafts.');
    if(cmd.extension!==undefined && (cmd.output!=='export'||!['txt','json','csv','md'].includes(cmd.extension)))throw Error('Invalid text export.');
    if(cmd.output==='workspace'&&(cmd.wasm||cmd.steps||String(cmd.template).includes('{{selection}}')))throw Error('Workspace views use page templates only.');
    if(cmd.wasm!==undefined && (typeof cmd.wasm!=='string'||!/^AGFzbQE[A-Za-z0-9+/]*={0,2}$/.test(cmd.wasm)))throw Error('Invalid WebAssembly plugin.');
    if (cmd.steps!==undefined && (!Array.isArray(cmd.steps) || cmd.steps.length>8 ||
        cmd.steps.some(op=>!operations.includes(op)))) throw Error('Invalid transformations.');
    if (!id(cmd.id) || seen.has(cmd.id) || !title(cmd.label) || typeof cmd.template !== 'string' || !cmd.template.trim()) {
      throw new Error('Invalid or duplicate command.');
    }
    seen.add(cmd.id);
    for (const match of cmd.template.matchAll(/{{(.*?)}}/g)) {
      if (!tokens.includes(match[1]!)) throw new Error('Unknown placeholder '+match[0]);
    }
  }
  return pack;
}

export function createDraft(cmd:DraftCommand,doc:{name:string;content:string}|undefined, selection:string, now=new Date()) {
  const values = new Map<string,string>();
  const text = doc?.content ?? '';
  let stats:ReturnType<typeof writingStats>|undefined;
  let size = cmd.template.length;
  return cmd.template.replace(/{{(.*?)}}/g,(_,token:string) => {
    if (!doc && token !== 'date') throw new Error('Open a document first.');
    if (token === 'selection' && !selection.trim()) throw new Error('Select text in the editor first.');
    if (!values.has(token)) {
      let value:string;
      switch (token) {
        case 'date': value = [now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-'); break;
        case 'name': value = doc!.name; break;
        case 'document': value = text; break;
        case 'selection': value = selection; break;
        case 'tasks': value = checklist(text).filter(t => !t.checked).map(t => '- [ ] '+t.label).join('\n'); break;
        case 'properties': value=JSON.stringify(Object.fromEntries(properties(text,true).fields.map(f=>[f.key,f.value]))); break;
        case 'words': value = String((stats ??= writingStats(text)).words); break;
        case 'outline': value = (stats ??= writingStats(text)).outline.map(h => '  '.repeat(h.depth-1)+'- '+h.label).join('\n'); break;
        default: throw new Error('Unknown placeholder.');
      }
      values.set(token,value);
    }
    const value = values.get(token)!;
    size += value.length;
    if (size > 2000000) throw new Error('Generated draft is too large.');
    return value;
  });
}

export function permissions(cmd:DraftCommand) {
  return [...new Set([...cmd.template.matchAll(/{{(.*?)}}/g)].map(m=>m[1]!).filter(t=>t!=='date'))];
}
export function canRun(pack:InstalledPack,command:DraftCommand){
  return pack.enabled && pack.pack.commands.includes(command) && grantsFor(command).every(key=>pack.grants?.includes(key));
}
export function grantsFor(command:DraftCommand){
  const input=permissions(command);
  if(!command.input && !command.wasm && (!command.output||command.output==='draft')&&!input.includes('properties'))return [];
  return [...(command.wasm?['execute']:[]),...(command.input?['file']:[]),...(command.output && !['draft','report'].includes(command.output)?[command.output]:[]),...input];
}
export function runTransforms(input:string,steps:Operation[],wasm?:string) {
  return new Promise<string>((resolve,reject)=>{
    const worker=new Worker(new URL('./transforms.worker.ts',import.meta.url),{type:'module'});
    const finish=()=>{clearTimeout(timer);worker.terminate();};
    const timer=setTimeout(()=>{finish();reject(Error('Extension timed out.'));},5000);
    worker.onmessage=({data})=>{finish();if(data.error)reject(Error(data.error));else resolve(data.value);};
    worker.onerror=()=>{finish();reject(Error('Could not run extension.'));};
    worker.postMessage({input,steps:[...steps],wasm});
  });
}
