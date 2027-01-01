import { Dialog } from 'quasar';
import type { AgentProfile } from './types';
import {tr} from '../locale';
import { billing,destination, profileLocality, typeInfo } from './types';

const where = (a: AgentProfile) =>
  profileLocality(a) === 'local' ? 'goes to a local server that may forward requests' : `is sent to ${typeInfo(a.type).label} (“${a.name}”)`;

const projectLabel = (project: string | null) =>
  project ? `“${project.split(/[\\/]/).pop()}”` : 'files opened outside a project';

/** First use in a project: ask which agent its documents may be shared with. */
export function askConnect(project: string | null, agents: AgentProfile[]): Promise<string | null> {
  return new Promise((resolve) => {
    Dialog.create({
      title: 'Connect an assistant to this project',
      message:
        `Pick the assistant that may read and edit documents in ${projectLabel(project)}. ` +
        'Only connected assistants can be used here. You can change this later in Settings.',
      options: {
        type: 'radio',
        model: agents[0]?.id ?? '',
        items: agents.map((a) => ({
          label: `${a.name} — ${typeInfo(a.type).label} · ${destination(a)} · ${tr(billing(a.type))}`,
          value: a.id,
        })),
      },
      cancel: true,
      ok: { label: 'Connect', color: 'primary' },
      persistent: true,
    })
      .onOk((id: string) => resolve(id))
      .onCancel(() => resolve(null));
  });
}

export type SwitchChoice = 'add' | 'replace' | null;

/** Switching to an agent the project isn't connected to: explicit, informed consent. */
export function confirmSwitch(project: string | null, from: AgentProfile[], to: AgentProfile): Promise<SwitchChoice> {
  return new Promise((resolve) => {
    Dialog.create({
      title: 'Use a different assistant for this project?',
      html: true,
      message:
        `<p>${esc(projectLabel(project))} is connected to <b>${from.map((a) => esc(a.name)).join(', ') || 'no assistant'}</b>.</p>` +
        `<p>If you continue, content from this project ${esc(where(to))}.</p><p>${esc(tr(typeInfo(to.type).description))}</p>` +
        '<p class="text-warning"><b>Some documents may only be allowed on specific subscriptions</b> ' +
        '(for example local only, or only through a company-managed Enterprise account). ' +
        'Check before you continue.</p>',
      options: {
        type: 'radio',
        model: 'add',
        items: [
          { label: `Also allow “${to.name}” for this project`, value: 'add' },
          { label: `Only allow “${to.name}” (disconnect the others)`, value: 'replace' },
        ],
      },
      cancel: { label: 'Keep current' },
      ok: { label: 'Switch', color: 'negative' },
      persistent: true,
    })
      .onOk((c: SwitchChoice) => resolve(c))
      .onCancel(() => resolve(null));
  });
}

function esc(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}
