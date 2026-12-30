import { createApp } from 'vue'
import '@etesian-design/tokens/styles/tokens.css'
import '@etesian-design/tokens/styles/base.css'
import '@etesian-design/vue/style.css'
import { icons } from '@etesian-design/vue/components/icons'
import { quasarExtraPaths } from '@etesian-design/quasar'
import Prototype from './Prototype.vue'

// Share Etesian's own formatting glyphs with HdToolIcon in this isolated preview.
for (const name of [
  'bold',
  'italic',
  'underline',
  'strike',
  'list-ul',
  'list-ol',
  'quote',
  'fullscreen',
])
  icons[name] ??= quasarExtraPaths[name]
createApp(Prototype).mount('#app')
