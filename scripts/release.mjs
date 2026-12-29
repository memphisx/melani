import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function bump(messages) {
  let level = 0;
  for (const message of messages) {
    const header = /^([a-z]+)(?:\([^)\n]+\))?(!)?:[ \t]+\S/.exec(message);
    if (header?.[2] || /^BREAKING[ -]CHANGE:[ \t]+\S/m.test(message)) return 3;
    if (header?.[1] === 'feat') level = 2;
    if (['fix', 'perf', 'revert'].includes(header?.[1])) level = Math.max(level, 1);
  }
  return level;
}

export function plan({ tags, messagesSince, beta, initial }) {
  // tags are reachable from HEAD, newest version first. A beta never consumes a stable bump.
  const stable = tags.find(t => /^v\d+\.\d+\.\d+$/.test(t));
  const level = bump(messagesSince(stable));
  if (!level) return '';
  const [major, minor, patch] = (stable?.slice(1) ?? initial).split('.').map(Number);
  let version = initial;
  if (level === 3) version = `${major + 1}.0.0`;
  else if (stable && level === 2) version = `${major}.${minor + 1}.0`;
  else if (stable) version = `${major}.${minor}.${patch + 1}`;
  if (!beta) return version;
  const previous = tags.find(t => t.startsWith('v' + version + '-beta.') && /-beta\.\d+$/.test(t));
  if (previous && !bump(messagesSince(previous))) return '';
  return version + '-beta.' + (previous ? Number(previous.split('.').pop()) + 1 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  const version = plan({
    tags: git('tag', '--merged', 'HEAD', '--sort=-version:refname').split('\n'),
    messagesSince: tag => git('log', '--format=%B', '-z', tag ? tag + '..HEAD' : 'HEAD').split('\0'),
    beta: process.env.GITHUB_REF === 'refs/heads/beta',
    initial: JSON.parse(readFileSync('package.json', 'utf8')).version,
  });
  if (version && !/^\d+\.\d+\.\d+(-beta\.\d+)?$/.test(version)) throw Error('Invalid release version');
  console.log(version ? 'Release v' + version : 'No release required');
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'version=' + version + '\n');
}
