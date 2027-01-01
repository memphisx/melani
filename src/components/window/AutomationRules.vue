<template>
  <q-expansion-item icon="bolt" :label="$t('Local automations')" class="q-mb-md">
    <div class="q-pa-sm">
      <div class="text-caption">
        {{ $t('Rules apply across this profile. Leave filters empty to match all documents.') }}
      </div>
      <q-list separator>
        <q-item v-for="(rule, i) in rules" :key="i">
          <q-item-section side
            ><q-toggle
              :model-value="rule.enabled"
              :aria-label="$t('Enable rule')"
              @update:model-value="(enabled) => saveRules(rules.map((r, j) => (i === j ? { ...r, enabled } : r)))"
          /></q-item-section>
          <q-item-section
            >{{ $t(rule.event) }} · {{ $t(rule.action)
            }}<q-item-label caption>{{
              [rule.filename, rule.contains, rule.message].filter(Boolean).join(' · ')
            }}</q-item-label></q-item-section
          >
          <q-item-section side
            ><q-btn
              flat
              round
              dense
              icon="delete"
              :aria-label="$t('Delete rule')"
              @click="saveRules(rules.filter((_, j) => i !== j))"
          /></q-item-section> </q-item
      ></q-list>
      <q-select
        dense
        :label="$t('When')"
        v-model="draft.event"
        :option-label="(value) => (value ? $t(value) : value)"
        :options="[...events]"
        @update:model-value="draft.action = actions[0]"
      />
      <q-input dense clearable v-model="draft.filename" :label="$t('Filename contains')" />
      <q-input dense clearable v-model="draft.contains" :label="$t('Document contains')" />
      <q-select
        dense
        :label="$t('Then')"
        v-model="draft.action"
        :option-label="(value) => (value ? $t(value) : value)"
        :options="draft.event === 'Saved' ? [...actions] : actions.slice(0, 2)"
      />
      <q-input v-if="draft.action === 'Reminder'" dense :label="$t('Reminder text')" v-model="draft.message" />
      <p v-if="draft.action === actions[2]" class="text-caption">
        {{ $t('Each matching save creates a separate, unencrypted local note containing the entire document.') }}
      </p>
      <q-btn
        flat
        no-caps
        icon="add"
        :label="$t('Add rule')"
        :disable="rules.length >= 30 || (draft.action === 'Reminder' && !draft.message.trim())"
        @click="add"
      /></div
  ></q-expansion-item>
</template>
<script setup lang="ts">
import { ref } from 'vue';
import { rules, saveRules, actions, events, type Rule } from '@/services/automations';
const defaults: Rule = { event: 'Saved', action: 'Word count', filename: '', contains: '', message: '', enabled: true };
const draft = ref({ ...defaults });
function add() {
  const r = draft.value;
  if (
    saveRules([
      ...rules.value,
      {
        ...r,
        filename: r.filename || '',
        contains: r.contains || '',
        message: r.action === 'Reminder' ? r.message : '',
      },
    ])
  )
    draft.value = { ...defaults };
}
</script>
