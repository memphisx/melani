export type Card = { layer?:number; id: string; name: string; x: number; y: number; image?: string; group?: string; shape?: "Box"|"Oval" };
export type Board = { cards: Card[]; edges: [string, string,string?][]; strokes?:string[] };
export function exportCanvas(board: Board) {
  const index = new Map(board.cards.map((c, i) => [c.id, i]));
  return JSON.stringify({
    format: 'melani-canvas-1',
    cards: board.cards.map(({ id, ...card }) => card),
    edges: board.edges.map(([a,b,label])=>[index.get(a),index.get(b),...(label?[label]:[])]),
    strokes:board.strokes??[],
  });
}
export function importCanvas(input: string, pages: { name: string; id: string }[]): Board {
  const value = JSON.parse(input);
  if (
    value?.format !== 'melani-canvas-1' ||
    !Array.isArray(value.cards) ||
    value.cards.length > 120 ||
    !Array.isArray(value.edges) ||
    value.edges.length > 7140
  )
    throw Error('Invalid canvas.');
  const linked = new Set<string>();
  const cards: Card[] = value.cards.map((c: Card) => {
    if (
      typeof c?.name !== 'string' ||
      c.name.length > 500 ||
      !Number.isFinite(c.x) ||
      !Number.isFinite(c.y) ||
      c.x < 0 ||
      c.x > 2220 ||
      c.y < 0 ||
      c.y > 1490 ||
      (c.shape!==undefined&&!['Box','Oval'].includes(c.shape))||
      (c.group !== undefined && (typeof c.group !== 'string' || c.group.length > 60)) ||
      (c.image !== undefined &&
        (typeof c.image !== 'string' || !/^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(c.image)))
    )
      throw Error('Invalid canvas card.');
    const matches = pages.filter((p) => p.name === c.name);
    const target =
      !c.image && !c.shape && matches.length === 1 && !linked.has(matches[0]!.id) ? matches[0]!.id : crypto.randomUUID();
    linked.add(target);
    return {
      ...(Number.isInteger(c.layer)&&c.layer!>=0&&c.layer!<=99?{layer:c.layer}:{}),
      id: target,
      name: c.name,
      x: c.x,
      y: c.y,
      ...(c.shape?{shape:c.shape}:{}),
      ...(c.group ? { group: c.group } : {}),
      ...(c.image ? { image: c.image } : {}),
    };
  });
  const edges = value.edges.map((pair: number[]) => {
    if (
      !Array.isArray(pair) ||
      ![2,3].includes(pair.length) ||
      (pair.length===3&&(typeof pair[2]!=='string'||String(pair[2]).length>80))||
      pair[0] === pair[1] ||
      pair.slice(0,2).some((i) => !Number.isInteger(i) || !cards[i])
    )
      throw Error('Invalid connection.');
    return [cards[pair[0]!]!.id, cards[pair[1]!]!.id,...(pair[2]?[String(pair[2])]:[])];
  });
  const strokes=value.strokes??[];
  if(!Array.isArray(strokes)||strokes.length>300||strokes.some(line=>typeof line!=='string'||line.length>30000||!/^\d{1,4},\d{1,4}( \d{1,4},\d{1,4})*$/.test(line)))throw Error('Invalid drawing.');
  return { cards, edges,strokes };
}
