import { ref } from 'vue';
import { Notify } from 'quasar';
import { writingStats } from './writing';
import { writeNote } from './notes';
export const events = ['Created', 'Opened', 'Edited', 'Saved', 'Moved'] as const;
export const actions = ['Word count', 'Reminder', 'Copy saved document to quick notes'] as const;
export type EventName = (typeof events)[number];
export interface Rule {
  event: EventName;
  action: (typeof actions)[number];
  filename: string;
  contains: string;
  message: string;
  enabled: boolean;
}
const key = 'melani.rules.v1';
function read(): Rule[] {
  try {
    const items: Rule[] = JSON.parse(localStorage.getItem(key) ?? '[]');
    return items
      .filter(
        (r) =>
          r &&
          events.includes(r.event) &&
          actions.includes(r.action) &&
          [r.filename, r.contains, r.message].every((s) => typeof s === 'string') &&
          typeof r.enabled === 'boolean',
      )
      .slice(0, 30);
  } catch {
    return [];
  }
}
export const rules = ref<Rule[]>(read());
export function saveRules(next: Rule[]) {
  try {
    localStorage.setItem(key, JSON.stringify(next));
    rules.value = next;
    return true;
  } catch {
    Notify.create({ type: 'warning', message: 'Could not save automation rules.' });
    return false;
  }
}
type Source = { name: string; content: string; id: string };
export function matchesRule(r: Rule, event: EventName, d: Source) {
  return (
    r.enabled &&
    r.event === event &&
    (r.action !== actions[2] || event === 'Saved') &&
    d.name.toLowerCase().includes(r.filename.toLowerCase()) &&
    d.content.toLowerCase().includes(r.contains.toLowerCase())
  );
}
const pending = new Map<string, ReturnType<typeof setTimeout>>();
export function automate(event: EventName, doc: Source) {
  if (!rules.value.length) return;
  const { name, content, id } = doc;
  function run() {
    for (const rule of rules.value) {
      if (!matchesRule(rule, event, { name, content, id })) continue;
      if (rule.action === actions[2]) {
        void writeNote(null, {
          id: crypto.randomUUID(),
          content: '# ' + name + '\n\n' + content,
          pinned: false,
          updatedAt: Date.now(),
        }).catch(() => Notify.create({ type: 'warning', message: 'Could not copy ' + name + ' to notes.' }));
      } else
        Notify.create({
          message: name + ' · ' + (rule.action === 'Reminder' ? rule.message : writingStats(content).words + ' words'),
        });
    }
  }
  if (event !== 'Edited') {
    run();
    return;
  }
  clearTimeout(pending.get(id));
  pending.set(
    id,
    setTimeout(() => {
      pending.delete(id);
      run();
    }, 1000),
  );
}
