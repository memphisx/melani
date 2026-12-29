import { defineBoot } from '#q-app';
import {
  IconSet, QBtn, QBtnDropdown, QBtnGroup, QBtnToggle, QCard, QChip, QField, QInput, QSelect, QSlider, QStepper, QTab, QTabs,
} from 'quasar';
import { EtesianQuasar, etesianIconSet } from '@etesian-design/quasar';

/**
 * Etesian Design Language for Quasar.
 * Quasar CLI tree-shakes components, so the ones Etesian sets default props on
 * are registered globally here first (EtesianQuasar patches registered components only).
 */
export default defineBoot(({ app }) => {
  const components = { QBtn, QBtnDropdown, QBtnGroup, QBtnToggle, QCard, QChip, QField, QInput, QSelect, QSlider, QStepper, QTab, QTabs };
  for (const [name, c] of Object.entries(components)) app.component(name, c);
  IconSet.set(etesianIconSet as Parameters<typeof IconSet.set>[0]);
  // Light mode follows Etesian's default "hybrid" mode (light pages, dark chrome); dark mode syncs with Quasar Dark.
  app.use(EtesianQuasar, { mode: 'hybrid' });
});
