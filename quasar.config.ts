import { gunzipSync, gzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { defineConfig } from '@quasar/app-vite';
import { etesianBrand } from '@etesian-design/quasar';

export default defineConfig(() => ({
  boot: ['host', 'etesian', 'locale'],
  css: ['etesian.scss', 'app.scss'],
  extras: ['material-icons', 'material-symbols-outlined'],
  build: {
    // Tesseract resolves the language by its exact filename inside langPath.
    extendViteConf(config) {
      config.worker={...config.worker,format:'es'};
      config.plugins ??= [];
      config.plugins.push({
        name: 'melani-offline-languages',
        apply: 'build',
        buildStart() {
          // A .gz URL can be decoded by HTTP servers before the offline integrity check.
          this.emitFile({ type:'asset', fileName:'assets/greek.bin',
            source:gzipSync(readFileSync('node_modules/dictionary-el/index.dic')) });
          for (const lang of ['eng','ell']) this.emitFile({ type:'asset', fileName:'assets/'+lang+'.traineddata',
            source:gunzipSync(readFileSync('node_modules/@tesseract.js-data/'+lang+'/4.0.0_best_int/'+lang+'.traineddata.gz')) });
        },
      });
    },
    // Electron 45 embeds Node 24. Build tools run on Node 26.
    target: { browser: ['es2022', 'chrome130'], node: 'node24' },
    typescript: { strict: true, vueShim: true },
    vueRouterMode: 'hash',
    alias: {
      'src-shared': fileURLToPath(new URL('./src-shared', import.meta.url)),
      // Markdown also runs in the search worker, where the browser decoder's
      // document.createElement is unavailable. Resolve the DOM-free export.
      'decode-named-character-reference': createRequire(import.meta.url).resolve('decode-named-character-reference'),
    },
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
      ...(process.env.MELANI_SIGN === 'true' ? {
        extraMetadata: { melaniSigned: true },
        publish: { provider: 'generic' as const, url: 'https://github.com/memphisx/melani/releases/latest/download/' },
      } : {}),
      forceCodeSigning: process.env.MELANI_SIGN === 'true',
      mac: { extendInfo:{ NSMicrophoneUsageDescription:'Melani uses your microphone for dictation and slide narration when you start recording.' }, target: ['dmg', 'zip'], notarize: process.env.MELANI_SIGN === 'true' },
      win: { target: ['nsis', 'zip'] },
      linux: { target: ['AppImage', 'tar.gz'], category: 'Office' },
    },
  },
}));
