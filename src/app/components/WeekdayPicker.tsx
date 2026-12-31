const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Pick one or more weekdays (0 = Sunday). The last one left can't be turned off. */
export function WeekdayPicker({ days, onChange }: { days: number[]; onChange: (days: number[]) => void }) {
  const toggle = (day: number) => {
    const next = days.includes(day) ? days.filter((d) => d !== day) : [...days, day].sort((a, b) => a - b);
    if (next.length) onChange(next);
  };

  return (
    <fieldset>
      <legend className="block text-sm text-gray-700 dark:text-white/70 mb-1">Days *</legend>
      <div className="grid grid-cols-7 gap-1">
        {DAYS.map((name, day) => {
          const on = days.includes(day);
          return (
            <button
              key={day}
              type="button"
              aria-label={name}
              aria-pressed={on}
              onClick={() => toggle(day)}
              className={`py-2 text-sm rounded-md border transition-colors ${
                on
                  ? 'bg-gray-900 text-white border-gray-900 dark:bg-white dark:text-gray-900 dark:border-white'
                  : 'bg-white text-gray-700 border-gray-300 dark:bg-white/[0.03] dark:text-white/70 dark:border-white/[0.15]'
              }`}
            >
              {name.slice(0, 3)}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
