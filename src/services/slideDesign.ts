export const themes = {
  Paper: { background: 'FFFFFF', ink: '172333', accent: 'EA650A' },
  Midnight: { background: '12243A', ink: 'F4F7FC', accent: '76CDD4' },
  Sage: { background: 'EEF4E8', ink: '193C33', accent: '39775E' },
};
export const layouts = ['Standard', 'Centred', 'Image left'] as const;
export type Layout = typeof layouts[number];
export type Theme = keyof typeof themes | `Custom-${string}`;
export function paletteFor(theme:Theme) {
  if (theme === 'Paper' || theme === 'Midnight' || theme === 'Sage') return themes[theme];
  const parts = /^Custom-([A-F0-9]{6})-([A-F0-9]{6})-([A-F0-9]{6})$/.exec(theme);
  return parts ? {background:parts[1]!,ink:parts[2]!,accent:parts[3]!} : themes.Paper;
}
export const themeNames = Object.keys(themes) as Theme[];
export function designMarker(theme: Theme, layout: Layout) {
  return `<!-- design: ${theme} / ${layout} -->`;
}
export function readDesign(raw: string) {
  const custom = /^<!-- design: (Custom-[A-F0-9]{6}-[A-F0-9]{6}-[A-F0-9]{6}) \/ /.exec(raw);
  const options = custom ? [custom[1] as Theme] : themeNames;
  for (const theme of options) for (const layout of layouts) {
    if (raw === designMarker(theme, layout)) return { theme, layout };
  }
}

export const templates = {
  Opening: designMarker('Midnight', 'Centred') + '\n\n# Presentation title\n\nA short introduction',
  Agenda: '# Agenda\n\n- Background\n- Findings\n- Next steps',
  Comparison: '# Results\n\n~~~bars\nJanuary: 20\nFebruary: 32\nMarch: 48\n~~~',
  Process: '# Process\n\n~~~flow\nResearch\nDraft\nReview\nPublish\n~~~',
  Closing: designMarker('Sage', 'Centred') + '\n\n# Questions?\n\nThank you',
};

export type Graphic = { kind: 'bars' | 'flow' | 'lines' | 'columns'; rows: string[]; range?: [number,number] };
export function graphic(kind: string, value: string): Graphic | undefined {
  if (kind !== 'bars' && kind !== 'flow' && kind!=='lines' && kind!=='columns') return;
  const rows = value.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  if (!rows.length || rows.length > 8 || rows.some(s => s.length > 60 || /^~~~/.test(s))) return;
  if (kind === 'bars' && rows.some(row => !/^.+:\s*\d+(?:\.\d+)?$/.test(row))) return;
  if(kind==='lines'||kind==='columns'){
    const length=rows[0]!.split(',').length;
    if(rows.some(row=>!/^.+:\s*\d+(?:\.\d+)?(?:\s*,\s*\d+(?:\.\d+)?){0,3}$/.test(row)||row.split(',').length!==length))return;
  }
  return { kind, rows };
}

export function graphicSource(g: Graphic) {
  return ['~~~' + g.kind, ...g.rows, '~~~'].join('\n');
}

// Generate a self-contained vector illustration. Labels are text, never markup.
export function graphicImage(g: Graphic, theme: Theme) {
  const { accent, ink, background } = paletteFor(theme);
  const interval = 540 / g.rows.length;
  const labels = g.rows.map(s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'));
  if(g.kind==='lines'||g.kind==='columns'){
    const series=g.rows.map(row=>row.slice(row.lastIndexOf(':')+1).split(',').map(Number));
    const high=Math.max(1,...series.flat()),step=900/g.rows.length;
    const colors=[accent,'4386bc','d18028','8f6fb5'];
    const x=(i:number)=>30+(i+.5)*step;
    const y=(n:number)=>462-n/high*410;
    const width=step*.75/series[0]!.length;
    const shapes=series[0]!.map((_,j)=>{
      const points=series.map((row,i)=>x(i)+','+y(row[j]!)).join(' ');
      return '<g fill="#'+colors[j]+'">'+(g.kind==='lines'?'<polyline fill="none" stroke="#'+colors[j]+'" stroke-width="5" points="'+points+'"/>':'')+
      series.map((row,i)=>g.kind==='lines'?'<circle cx="'+x(i)+'" cy="'+y(row[j]!)+'" r="8"/>':
        '<rect x="'+(x(i)-step*.375+j*width)+'" y="'+y(row[j]!)+'" width="'+width+'" height="'+(462-y(row[j]!))+'"/>').join('')+'</g>';
    }).join('');
    const names=labels.map((s,i)=>'<text x="'+x(i)+'" y="500" text-anchor="middle" font-size="'+Math.min(24,step*1.5/s.length)+'" fill="#'+ink+'">'+s+'</text>').join('');
    return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540">'+shapes+names+'</svg>');
  }
  const values = g.rows.map(row => Number(row.slice(row.lastIndexOf(':') + 1)));
  const max = Math.max(...values) || 1;
  const content = labels.map((label, i) => {
    const y = interval * (i + .5);
    const size = Math.min(36, 1380 / g.rows[i]!.length);
    if (g.kind === 'bars') {
      return `<text x="12" y="${y - 4}" font-size="${size}">${label}</text>
        <rect x="12" y="${y + 6}" width="${936 * values[i]! / max}" height="16" fill="#${accent}"/>`;
    }
    return `<rect x="20" y="${y - 23}" width="920" height="46" rx="8" fill="#${background}" stroke="#${accent}" stroke-width="3"/>
      <text x="480" y="${y + size * .32}" font-size="${size}" text-anchor="middle">${label}</text>` +
      (i ? `<path d="M480 ${y - interval + 23}V${y - 25}m-8 -9l8 9 8 -9" stroke="#${accent}" stroke-width="4" fill="none"/>` : '');
  }).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" fill="#${ink}" font-family="Arial,sans-serif">${content}</svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
