import { defineBoot } from '#q-app';
import {
  BRIDGE_GLOBAL,
  type Channel,
  type HostBridge,
  type HostEvents,
  type Req,
  type Res,
} from 'src-shared/host-api';

import { browserBridge } from '@/services/browser';

export const browserMode = import.meta.env.QUASAR_MODE === 'spa';

function getBridge(): HostBridge {
  if (browserMode) return browserBridge;
  const b = (window as unknown as Record<string, HostBridge | undefined>)[BRIDGE_GLOBAL];
  if (!b) throw new Error('Host bridge not available — running outside a supported host?');
  return b;
}

/** Typed access to the native host. The only way the UI touches the OS. */
export const host = {
  call<C extends Channel>(channel: C, ...payload: Req<C> extends void ? [] : [Req<C>]): Promise<Res<C>> {
    return getBridge().invoke(channel, payload[0]) as Promise<Res<C>>;
  },
  on<E extends keyof HostEvents>(event: E, cb: (p: HostEvents[E]) => void): () => void {
    return getBridge().on(event, cb as (p: unknown) => void);
  },
  pathForFile(file: File): string {
    return getBridge().pathForFile?.(file) ?? '';
  },
};

export default defineBoot(() => {
  getBridge();
});
