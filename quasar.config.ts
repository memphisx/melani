import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { defineConfig } from '@quasar/app-vite';
import { etesianBrand } from '@etesian-design/quasar';

export default defineConfig(() => ({
  boot: ['host', 'etesian'],
  css: ['etesian.scss', 'app.scss'],
  extras: ['material-icons', 'material-symbols-outlined'],
  build: {
    // Electron 45 embeds Node 24. Build tools run on Node 26.
    target: { browser: ['es2022', 'chrome130'], node: 'node24' },
    typescript: { strict: true, vueShim: true },
    vueRouterMode: 'hash',
    alias: { 'src-shared': fileURLToPath(new URL('./src-shared', import.meta.url)) },
  },
  // Fixed port: settings and history live in origin-scoped storage (localStorage/IndexedDB).
  devServer: { open: false, port: 9300, strictPort: true },
  framework: {
    config: {
      // Etesian brand colours; dark surfaces stay true black.
      brand: { ...etesianBrand, dark: '#000000', 'dark-page': '#000000' },
      dark: 'auto',
      ripple: false,
      notify: { position: 'top', timeout: 3000 },
    },
    plugins: ['Notify', 'Dialog', 'Dark', 'LocalStorage'],
  },
  electron: {
    preloadScripts: ['electron-preload'],
    bundler: 'builder',
    builder: {
      extraResources: [{ from: '../LICENSE', to: 'LICENSE-AGPL-3.0.txt' }],
      appId: 'app.markdownmaster',
      icon: fileURLToPath(new URL('./src-electron/electron-assets/icons/melani' + (process.platform === 'linux' ? '.png' : ''), import.meta.url)),
      electronVersion: createRequire(import.meta.url)('electron/package.json').version,
      artifactName: '${name}-${version}-${os}-${arch}.${ext}',
      mac: { target: ['dmg', 'zip'] },
      win: { target: ['nsis', 'zip'] },
      linux: { target: ['AppImage', 'tar.gz'], category: 'Office' },
    },
  },
}));
