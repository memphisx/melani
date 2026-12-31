import { watch, onBeforeUnmount } from 'vue';
import { Notify, date } from 'quasar';
import { useSettingsStore } from '@/stores/settings';
import { dailyNote } from '@/services/notes';

export function scheduleJournal() {
  const settings = useSettingsStore();
  let last = '';
  const check = async () => {
    const now = new Date(),
      day = date.formatDate(now, 'YYYY-MM-DD'),
      frequency = settings.s.journalFrequency;
    if (!['Daily', 'Weekdays', 'Mondays', 'Monthly'].includes(frequency) || last === day) return;
    if (
      (frequency === 'Weekdays' && [0, 6].includes(now.getDay())) ||
      (frequency === 'Mondays' && now.getDay() !== 1) ||
      (frequency === 'Monthly' && now.getDate() !== 1)
    )
      return;
    last = day;
    try {
      await dailyNote(now, settings.s.journalTemplate);
    } catch {
      Notify.create({ message: 'Could not create the daily note.', type: 'warning' });
    }
  };
  watch(() => settings.s.journalFrequency, check, { immediate: true });
  const timer = window.setInterval(check, 60000);
  onBeforeUnmount(() => clearInterval(timer));
}
