export const DATE_FILTER_SHORTCUTS = [
  { id: 'thisYearSoFar', label: 'This year so far' },
  { id: 'oneYear', label: 'One year' },
  { id: 'sixMonths', label: '6 months' },
  { id: 'lastYear', label: 'Last year' }
];

const SHORTCUT_LABELS = DATE_FILTER_SHORTCUTS.reduce((labels, shortcut) => {
  labels[shortcut.id] = shortcut.label;
  return labels;
}, {});


/**
 * Returns the human-readable label for a date shortcut id.
 * @param {string} shortcut
 * @returns {string|null}
 */
export function getDateShortcutLabel(shortcut) {
  return SHORTCUT_LABELS[shortcut] || null;
}


/**
 * Returns whether a date range filter value is a dynamic shortcut.
 * @param {*} value
 * @returns {boolean}
 */
export function isDateShortcutValue(value) {
  return Boolean(
    value &&
    typeof value === 'object' &&
    typeof value.shortcut === 'string' &&
    value.from === undefined &&
    value.to === undefined
  );
}


function dateToNumber(date) {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}


function shiftMonths(date, months) {
  const target = new Date(date.getFullYear(), date.getMonth() + months, 1);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(date.getDate(), lastDay));
  return target;
}


/**
 * Resolves a dynamic date shortcut to numeric yyyymmdd bounds.
 * Uses local calendar dates, matching the rest of the date filters.
 * @param {string} shortcut
 * @param {Date} [now]
 * @returns {{from: number, to: number}|null}
 */
export function resolveDateShortcut(shortcut, now = new Date()) {
  const current = now instanceof Date ? now : new Date(now);
  if (isNaN(current.getTime())) {
    return null;
  }

  const today = new Date(current.getFullYear(), current.getMonth(), current.getDate());
  const todayNum = dateToNumber(today);
  const year = today.getFullYear();

  switch (shortcut) {
    case 'thisYearSoFar':
      return { from: year * 10000 + 101, to: todayNum };
    case 'oneYear':
      return { from: dateToNumber(shiftMonths(today, -12)), to: todayNum };
    case 'sixMonths':
      return { from: dateToNumber(shiftMonths(today, -6)), to: todayNum };
    case 'lastYear':
      return { from: (year - 1) * 10000 + 101, to: (year - 1) * 10000 + 1231 };
    default:
      return null;
  }
}
