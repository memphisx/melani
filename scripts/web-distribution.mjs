// Include the browser sources even for local builds before a repository exists.
// Keep the archive scoped to build inputs. Never copy local npm credentials or .env files.
import { existsSync, readFileSync, readdirSync, copyFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { posix } from 'node:path';
import { zipSync, strToU8 } from 'fflate';

const files = {};
function add(path) {
  files['source/' + path] = readFileSync(path);
}
for (const name of readdirSync('public')) if (name.endsWith('-LICENSE.txt')) add('public/' + name);
for (const file of [
  'LICENSE', 'README.md', 'CONTRIBUTING.md', 'docs/guide.md', 'docs/assistants.md', 'docs/recovery.md', 'docs/shortcuts.md', 'ROADMAP.md', 'REVIEW.md', 'docs/compatibility.md', 'docs/extensions.md',
  '.nvmrc', 'package.json', 'package-lock.json', 'index.html', '.github/workflows/desktop.yml',
  'vitest.config.ts', 'playwright.config.ts', 'playwright.compat.config.ts',
  'scripts/safari.mjs', 'scripts/screenshots.mjs', 'scripts/smoke-package.mjs', 'scripts/format-samples.mjs', 'scripts/check-formats.sh',
  'scripts/assemble-release.sh', 'scripts/assemble-release.test.sh', 'scripts/package-mac.sh',
  'scripts/package-mac.test.sh', 'scripts/release.mjs', 'scripts/release.test.mjs',
  'scripts/verify-mac.sh', 'scripts/verify-package.sh',
  'quasar.config.ts', 'tsconfig.json', 'scripts/web-distribution.mjs', 'scripts/icons.mjs',
  'scripts/offline-worker.js', 'scripts/melani-192.png',
  'Dockerfile', 'docker/nginx.conf', '.dockerignore', 'scripts/check-image.sh',
  'scripts/android.sh', 'android/AndroidManifest.xml', 'android/MainActivity.java', 'android/widget.xml',
]) add(file);
function includeSources(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const path = dir + '/' + entry.name;
    if (entry.isDirectory()) includeSources(path);
    if (entry.isFile() && /\.(ts|vue|scss|css|json|png|webp|ico|icns|svg)$/.test(path)) add(path);
  }
}
for (const dir of ['docs/screenshots', 'test', 'e2e', 'src', 'src-shared', 'src-electron', 'public']) if (existsSync(dir)) includeSources(dir);
files['source/.npmrc'] = strToU8('@etesian-design:registry=https://npm.pkg.github.com\n//npm.pkg.github.com/:_authToken=${GITHUB_PACKAGES_TOKEN}\n');
// Readers should be able to follow relative documentation links offline.
for (const [name,bytes] of Object.entries(files)) {
  if (!name.endsWith('.md')) continue;
  for (const [,link] of bytes.toString('utf8').matchAll(/\]\(([^)\s]+)\)/g)) {
    if (/^(?:#|[a-z]+:)/i.test(link)) continue;
    const path = posix.join(posix.dirname(name),link.split('#')[0]);
    if (!files[path]?.length) throw new Error('Missing local link in '+name+' → '+link);
  }
}
copyFileSync('LICENSE', 'dist/spa/LICENSE.txt');
writeFileSync('dist/spa/source.zip', zipSync(files));

// Keep install metadata in the production browser distribution only.
const site = 'dist/spa/';
const {build}=await import('vite');
await build({configFile:false,publicDir:false,logLevel:'error',build:{outDir:site,emptyOutDir:false,
  lib:{entry:'src/oneDriveRedirect.ts',formats:['es'],fileName:()=> 'onedrive.js'}}});
writeFileSync(site+'onedrive.html','<!doctype html><meta charset="utf-8"><meta name="referrer" content="no-referrer"><title>Melani</title><body><script type="module" src="./onedrive.js"></script>');
copyFileSync('scripts/melani-192.png', site + 'melani-192.png');
copyFileSync('src-electron/electron-assets/icons/melani.png', site + 'melani-512.png');
writeFileSync(site + 'manifest.webmanifest', JSON.stringify({
  id: '/', name: 'Melani', short_name: 'Melani', description: 'Write with clarity.',
  start_url: '/', scope: '/', display: 'standalone', background_color: '#ffffff',
  icons: [192, 512].map(size => ({
    src: './melani-' + size + '.png', sizes: size + 'x' + size, type: 'image/png',
  })),
}));
const index = readFileSync(site + 'index.html', 'utf8');
const links = '<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/melani-192.png">';
if (!index.includes(links)) writeFileSync(site + 'index.html', index.replace('</head>', links + '</head>'));

const assets = [
  'index.html', 'manifest.webmanifest', 'melani.svg', 'melani-192.png', 'melani-512.png',
  'LICENSE.txt', ...readdirSync('public').filter(name => name.endsWith('-LICENSE.txt')).sort(), 'source.zip', ...readdirSync(site + 'assets').sort().map(name => 'assets/' + name),
].map(path => [path, 'sha256-' + createHash('sha256').update(readFileSync(site + path)).digest('base64')]);
const worker = readFileSync('scripts/offline-worker.js', 'utf8');
const version = createHash('sha256').update(JSON.stringify(assets)).update(worker).digest('hex');
writeFileSync(site + 'melani-sw.js',
  'const cacheName = "melani-shell-' + version + '";\nconst assets = ' + JSON.stringify(assets) + ';\n' + worker);
