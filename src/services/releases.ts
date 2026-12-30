export { version } from '../../package.json';
export const releasePage = 'https://github.com/memphisx/melani/releases/latest';
export function newerStable(current:string,tag:unknown) {
  const next = typeof tag === 'string' && /^v(\d+)\.(\d+)\.(\d+)$/.exec(tag);
  const running = /^(\d+)\.(\d+)\.(\d+)(-beta\.\d+)?$/.exec(current);
  if (!next || !running) throw new Error('Unexpected release version.');
  for (let i=1;i<=3;i++) {
    const diff = Number(next[i])-Number(running[i]);
    if (diff) return diff > 0;
  }
  return !!running[4];
}
export async function stableRelease(current:string) {
  const response = await fetch('https://api.github.com/repos/memphisx/melani/releases/latest',{
    credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error('GitHub returned HTTP '+response.status);
  const data = await response.json();
  return newerStable(current,data.tag_name) ? String(data.tag_name) : null;
}
