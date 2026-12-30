import { computed, onScopeDispose, ref, watch, type Ref } from 'vue';
import type { AgentProfile } from './types';
import type { TestResult } from './discovery';

export function useConnection(profile: Ref<AgentProfile>, check: (p: AgentProfile, signal: AbortSignal) => Promise<TestResult>) {
  const testing = ref(false);
  const result = ref<TestResult | null>(null);
  const models = computed(() => result.value?.models ?? []);
  const unlisted = computed(() => models.value.length > 0 && !models.value.includes(profile.value.model));
  let pending: AbortController | undefined;

  function reset() {
    pending?.abort();
    pending = undefined;
    result.value = null;
    testing.value = false;
  }
  watch(() => {
    const { id, type, binary, configDir, url, apiKey } = profile.value;
    return [id, type, binary, configDir, url, apiKey];
  }, reset, { flush: 'sync' });
  onScopeDispose(reset);

  async function test() {
    reset();
    const request = new AbortController();
    pending = request;
    testing.value = true;
    try {
      const response = await check({ ...profile.value }, request.signal);
      if (request.signal.aborted) return;
      result.value = response;
      if (!profile.value.model && models.value.length === 1) profile.value.model = models.value[0]!;
    } finally {
      if (pending === request) {
        pending = undefined;
        testing.value = false;
      }
    }
  }
  return { testing, result, models, unlisted, test, reset };
}
