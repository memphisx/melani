<template>
  <div class="q-gutter-sm">
    <div class="text-subtitle1">{{ $t('Portable project') }}</div>
    <div class="text-caption">
      {{
        $t(
          'Select Markdown documents. The ZIP also includes all Studio entries, attachments and saved searches, book.yaml and collection layouts in this workspace. It is unencrypted. Review private material before sharing.',
        )
      }}
    </div>
    <q-file
      dense
      multiple
      clearable
      use-chips
      v-model="extraFiles"
      :disable="busy"
      :label="$t('Additional files for Studio')"
    />
    <q-checkbox dense v-model="history" :label="$t('Include version history, review discussions and annotations')" />
    <div v-if="history" class="text-caption">{{ $t('Earlier revisions can contain deleted or private text.') }}</div>
    <q-select
      dense
      multiple
      use-chips
      emit-value
      map-options
      :label="$t('Included documents')"
      :options="pages.map((p) => ({ label: p.name, value: p.id }))"
      v-model="chosen"
    />
    <q-btn flat dense no-caps :label="$t('Select all visible documents')" @click="chosen = pages.map((p) => p.id)" />
    <q-btn flat dense no-caps icon="archive" :label="$t('Download project')" @click="archive" :disable="busy" />
    <q-separator />
    <div class="text-subtitle1">{{ $t('Import copies') }}</div>
    <div class="text-caption">
      Melani project ZIP, Obsidian vault ZIP, Notion Markdown or HTML ZIP, Evernote ENEX or zipped Scrivener project.
      Rich text is converted to simple Markdown. Keep the original.
    </div>
    <q-file
      dense
      :label="$t('Preview import')"
      :model-value="null"
      accept=".zip,.enex,.rtf,.html,.md"
      @update:model-value="preview"
      :disable="busy"
    />
    <template v-if="bundle">
      <div>
        {{ bundle.documents.length }} documents · {{ bundle.materials.length }} Studio entries ·
        {{ bundle.attachments.length }} attachments · {{ bundle.views.length }} collections
      </div>
      <div v-if="bundle.documents.some((d) => d.details)" class="text-caption">
        Includes history and review data for {{ bundle.documents.filter((d) => d.details).length }} documents.
      </div>
      <q-expansion-item v-if="bundle.attachments.length" dense :label="$t('Included attachments')">
        <div v-for="asset in bundle.attachments" :key="asset.id" class="q-px-md">
          {{ asset.file.name }} · {{ asset.file.size }} B
        </div>
      </q-expansion-item>
      <q-list separator
        ><q-item v-for="d in bundle.documents.slice(0, 50)" :key="d.path" dense
          ><q-item-section
            >{{ d.path
            }}<q-item-label caption class="ellipsis">{{ d.text.slice(0, 120) }}</q-item-label></q-item-section
          ></q-item
        ></q-list
      >
      <q-btn
        dense
        flat
        no-caps
        :disable="busy"
        :label="$t(browserMode ? 'Import into library' : 'Import into new folder')"
        @click="restore"
      />
    </template>
    <q-linear-progress v-if="busy" indeterminate />
    <div role="status">{{ status }}</div>
  </div>
</template>
<script setup lang="ts">
import { ref, shallowRef } from 'vue';
import { Notify } from 'quasar';
import type { Page } from '@/services/knowledge';
import { pack, unpack, restoreViews, type Bundle } from '@/services/transfer';
import type { Material, Attachment } from '@/services/studio';
import { browserMode, host } from '@/boot/host';
import { download } from '@/services/browser';
import { db } from '@/services/db';
import { useWorkspaceStore } from '@/stores/workspace';
const props = defineProps<{ scope: string; pages: Page[]; materials: Material[]; attachments: Attachment[] }>();
const emit = defineEmits<{ close: []; reload: [] }>();
const ws = useWorkspaceStore();
const bundle = shallowRef<Bundle>(),
  status = ref(''),
  busy = ref(false);
import { checkHistory, restoreDetails, type Details } from '@/services/libraryBackup';
const history = ref(false);
const extraFiles = shallowRef<File[] | null>(null);
const chosen = ref<string[]>([]);
async function run(fn: () => Promise<void>) {
  status.value = '';
  busy.value = true;
  try {
    await fn();
  } catch (e) {
    status.value = String(e);
  } finally {
    busy.value = false;
  }
}
async function archive() {
  await run(async () => {
    const path = ws.root ? ws.root + '/book.yaml' : '';
    const book = path && (await host.call('fs:stat', { path })) ? await host.call('fs:readFile', { path }) : undefined;
    download(
      'Melani.zip',
      await pack(
        props.scope,
        props.pages.filter((p) => chosen.value.includes(p.id)),
        props.materials,
        [
          ...props.attachments,
          ...(extraFiles.value ?? []).map((file) => ({ id: crypto.randomUUID(), scope: props.scope, file, text: '' })),
        ],
        book,
        history.value,
      ),
    );
  });
}
async function preview(file: File | null) {
  bundle.value = undefined;
  if (!file) return;
  await run(async () => {
    if (file.size > 134217728) throw Error('Select an archive under 128 MiB.');
    const result = unpack(file.name, new Uint8Array(await file.arrayBuffer()), props.scope);
    await checkHistory(
      result.documents.map(({ path, text, details }) => ({
        name: path,
        content: text,
        group: 0,
        ...(details ? { details } : {}),
      })),
    );
    bundle.value = result;
  });
}
async function restore() {
  const input = bundle.value;
  if (!input) return;
  await run(async () => {
    const parent = browserMode ? '' : await host.call('dialog:openFolder');
    if (!browserMode && !parent) return;
    const sep = parent?.includes('\\') ? '\\' : '/';
    const root = browserMode
      ? 'browser/' + crypto.randomUUID()
      : parent + sep + 'Melani-' + crypto.randomUUID().slice(0, 10);
    const scope = browserMode ? 'library' : 'project:' + root;
    const pages = input.documents.map((d) => ({
      name: d.path.split('/').at(-1)!,
      id: root + sep + d.path.split('/').join(sep),
      content: d.text,
    }));
    if (!browserMode) {
      if (await host.call('fs:stat', { path: root })) throw Error('Destination exists.');
      await host.call('fs:mkdir', { path: root });
      if (input.book)
        await host.call('fs:writeFile', { path: root + sep + 'book.yaml', content: input.book, expected: null });
      for (const p of pages) {
        await host.call('fs:mkdir', { path: p.id.slice(0, p.id.lastIndexOf(sep)) });
        await host.call('fs:writeFile', { path: p.id, content: p.content, expected: null });
      }
    }
    const metadata = new Map<string, Details>();
    input.documents.forEach((d, i) => {
      if (d.details) metadata.set(pages[i]!.id, d.details);
    });
    await db.transaction(
      'rw',
      [db.library, db.materials, db.attachments, db.files, db.versions, db.annotations, db.reviews],
      async () => {
        await restoreDetails(metadata, browserMode ? null : root);
        if (browserMode)
          await db.library.bulkAdd(pages.map((p) => ({ path: p.id, content: p.content, updatedAt: Date.now() })));
        await db.materials.bulkAdd(input.materials.map((m) => ({ ...m, scope })));
        await db.attachments.bulkAdd(input.attachments.map((m) => ({ ...m, scope })));
      },
    );
    if (browserMode && input.book) download('book.yaml', input.book);
    bundle.value = undefined;
    try {
      restoreViews(input, scope, pages);
    } catch {
      Notify.create('Files imported. Some layouts could not be restored.');
    }
    if (!browserMode) await ws.openFolder(root);
    Notify.create('Imported copies. Reopen Workspace to see the new documents.');
    emit('close');
  });
}
</script>
