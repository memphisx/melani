// Include the browser sources even for local builds before a repository exists.
// Keep the archive scoped to build inputs. Never copy local npm credentials or .env files.
import { existsSync, readFileSync, readdirSync, copyFileSync, writeFileSync } from 'node:fs';
import { zipSync, strToU8 } from 'fflate';

const files = {};
function add(path) {
  files['source/' + path] = readFileSync(path);
}
for (const file of [
  'LICENSE', 'README.md', '.nvmrc', 'package.json', 'package-lock.json', 'index.html',
  'quasar.config.ts', 'tsconfig.json', 'scripts/web-distribution.mjs', 'scripts/icons.mjs',
  'Dockerfile', 'docker/nginx.conf', '.dockerignore', 'scripts/check-image.sh',
  'scripts/android.sh', 'android/AndroidManifest.xml', 'android/MainActivity.java',
]) add(file);
function includeSources(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const path = dir + '/' + entry.name;
    if (entry.isDirectory()) includeSources(path);
    if (entry.isFile() && /\.(ts|vue|scss|css|json|png|webp|ico|icns|svg)$/.test(path)) add(path);
  }
}
for (const dir of ['src', 'src-shared', 'src-electron', 'public']) if (existsSync(dir)) includeSources(dir);
files['source/.npmrc'] = strToU8('@etesian-design:registry=https://npm.pkg.github.com\n//npm.pkg.github.com/:_authToken=${GITHUB_PACKAGES_TOKEN}\n');
copyFileSync('LICENSE', 'dist/spa/LICENSE.txt');
writeFileSync('dist/spa/source.zip', zipSync(files));
