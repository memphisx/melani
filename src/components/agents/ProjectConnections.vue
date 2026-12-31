<template>
  <div>
    <div class="text-body2 mm-text-2 q-mb-sm">
      Each project only shares its documents with the assistants connected to it.
      The starred assistant is the project's default.
    </div>
    <q-list bordered separator class="rounded-borders">
      <q-item v-for="[key, b] in entries" :key="key">
        <q-item-section>
          <q-item-label class="ellipsis">
            <q-icon :name="key === LOOSE_FILES ? 'description' : 'folder'" class="q-mr-xs" />{{ label(key) }}
          </q-item-label>
          <div class="row q-gutter-xs q-mt-xs">
            <q-chip v-for="id in b.allowed" :key="id" dense removable :icon="b.defaultId === id ? 'star' : 'star_outline'"
              :color="b.defaultId === id ? 'primary' : undefined" :text-color="b.defaultId === id ? 'white' : undefined"
              clickable @click="b.defaultId = id" @remove="disconnect(key, id)">
              {{ settings.agent(id)?.name ?? 'Removed assistant' }}
            </q-chip>
            <q-btn-dropdown v-if="addable(b.allowed).length" dense size="sm" icon="add" :label="$t('Connect')">
              <q-list dense>
                <q-item v-for="a in addable(b.allowed)" :key="a.id" v-close-popup clickable @click="connect(key, a.id)">
                  <q-item-section>{{ a.name }}</q-item-section>
                </q-item>
              </q-list>
            </q-btn-dropdown>
          </div>
        </q-item-section>
        <q-item-section side>
          <q-btn flat dense round icon="link_off" @click="settings.setBinding(key === LOOSE_FILES ? null : key, null)">
            <q-tooltip>Disconnect all (you'll be asked again on next use)</q-tooltip>
          </q-btn>
        </q-item-section>
      </q-item>
      <q-item v-if="!entries.length">
        <q-item-section class="mm-text-2 text-caption">
          No projects connected yet. You'll be asked to pick an assistant the first time you use one in a project.
        </q-item-section>
      </q-item>
    </q-list>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { LOOSE_FILES, useSettingsStore } from '@/stores/settings';
import { confirmSwitch } from '@/services/agents/guard';

const settings = useSettingsStore();
const entries = computed(() => Object.entries(settings.s.projectAgents));
const label = (k: string) => (k === LOOSE_FILES ? 'Files outside a project' : k);
const addable = (allowed: string[]) => settings.s.agents.filter((a) => !allowed.includes(a.id));

async function connect(key: string, id: string) {
  const project = key === LOOSE_FILES ? null : key;
  const b = settings.binding(project)!;
  const choice = await confirmSwitch(project, b.allowed.flatMap((x) => settings.agent(x) ?? []), settings.agent(id)!);
  if (!choice) return;
  settings.setBinding(project, choice === 'replace' ? { allowed: [id], defaultId: id } : { allowed: [...b.allowed, id], defaultId: b.defaultId });
}

function disconnect(key: string, id: string) {
  const project = key === LOOSE_FILES ? null : key;
  const b = settings.binding(project)!;
  const allowed = b.allowed.filter((x) => x !== id);
  settings.setBinding(project, allowed.length ? { allowed, defaultId: b.defaultId === id ? allowed[0]! : b.defaultId } : null);
}
</script>
