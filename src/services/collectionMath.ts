import { calculate } from './sheet';
import type { Page } from './knowledge';

export function calculated(page: Pick<Page, 'fields'>, formula: string) {
  if (!formula.trim()) return '';
  const inputs: string[] = [];
  const expression = formula
    .trim()
    .replace(/^=/, '')
    .replace(/\{([^{}]+)\}/g, (_, key: string) => {
      const item = page.fields.find((f) => f.key === key.trim());
      if (!item || item.type !== 'Number' || inputs.length >= 25) return '?';
      inputs.push(item.value);
      return String.fromCharCode(64 + inputs.length) + '1';
    });
  return calculate([[...inputs, '=' + expression]])[0]!.at(-1)!;
}
export function summaryValues(values: string[]) {
  const numbers = values.filter((v) => v.trim() && Number.isFinite(Number(v))).map(Number);
  const sum = numbers.reduce((a, b) => a + b, 0);
  return numbers.length ? 'Sum ' + sum.toLocaleString() + ' · Average ' + (sum / numbers.length).toLocaleString() : '';
}

// Roll up an inbound relation, e.g. SUM(project -> hours) on a project page.
export function rollupFormula(page:Page,pages:Page[],formula:string){
 const expression=formula.replace(/\b(SUM|COUNT|AVG|MIN|MAX)\(([\w.-]+)\s*->\s*([\w.-]+)\)/gi,(_,op:string,key:string,field:string)=>{
  const related=pages.filter(p=>p.fields.some(f=>f.key===key&&f.type==='Relation'&&page.names.includes(f.value.toLowerCase())&&pages.filter(q=>q.names.includes(f.value.toLowerCase())).length===1));
  const values=related.map(p=>p.fields.find(f=>f.key===field&&f.type==='Number')).filter(Boolean).map(f=>Number(f!.value));
  const sum=values.reduce((a,b)=>a+b,0);
  switch(op.toUpperCase()){
   case 'COUNT':return String(related.length);
   case 'MIN':return String(values.length?Math.min(...values):0);
   case 'MAX':return String(values.length?Math.max(...values):0);
   case 'AVG':return String(sum/Math.max(values.length,1));
   default:return String(sum);
  }
 });
 return calculated(page,expression);
}
