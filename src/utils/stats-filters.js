import { isDateShortcutValue, resolveDateShortcut } from './date-filter-shortcuts';


export const STATS_FILTER_KEYS = [
  'siteName',
  'pilotName',
  'gliderName',
  'formattedDate'
];


function toDateNum(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const number = Number(value);
  return isFinite(number) ? number : null;
}


export function dateToNum(date) {
  const current = date instanceof Date ? date : new Date(date);
  if (isNaN(current.getTime())) {
    return null;
  }
  return current.getFullYear() * 10000 + (current.getMonth() + 1) * 100 + current.getDate();
}


/**
 * Returns whether a stats filter value actually narrows the dashboard.
 * @param {*} value
 * @returns {boolean}
 */
export function isActiveStatsFilter(value) {
  if (!value || value === 'All') {
    return false;
  }
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  if (typeof value === 'object') {
    if (isDateShortcutValue(value)) {
      return true;
    }
    return toDateNum(value.from) !== null || toDateNum(value.to) !== null;
  }
  if (typeof value === 'string') {
    return value.trim() !== '';
  }
  return true;
}


/**
 * Keeps only active stats filters, dropping empty selections and "All".
 * @param {*} stored
 * @returns {object}
 */
export function normalizeStatsFilters(stored) {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) {
    return {};
  }
  const filters = {};
  STATS_FILTER_KEYS.forEach(key => {
    const value = stored[key];
    if (isActiveStatsFilter(value)) {
      filters[key] = value;
    }
  });
  return filters;
}


export function getSelectFilterValues(value) {
  if (!value || value === 'All') {
    return null;
  }
  if (Array.isArray(value)) {
    const values = value.filter(item => item !== null && item !== undefined && item !== '');
    return values.length ? values : null;
  }
  if (typeof value === 'string') {
    return value.trim() !== '' ? [ value ] : null;
  }
  return null;
}


/**
 * Resolves the date range filter value to inclusive yyyymmdd bounds.
 * Shortcuts are resolved dynamically against `now`; custom ranges may have an
 * open lower or upper bound.
 * @param {*} value
 * @param {Date} [now]
 * @returns {{from: number|null, to: number|null}|null}
 */
export function resolveStatsDateFilter(value, now = new Date()) {
  if (!value || value === 'All') {
    return null;
  }
  if (isDateShortcutValue(value)) {
    return resolveDateShortcut(value.shortcut, now);
  }
  if (typeof value === 'object') {
    const from = toDateNum(value.from);
    const to = toDateNum(value.to);
    if (from === null && to === null) {
      return null;
    }
    return { from, to };
  }
  return null;
}


/**
 * Filters normalized stats flights by the dashboard filter values.
 * @param {Array} flights
 * @param {object} [filters]
 * @param {Date} [now]
 * @returns {Array}
 */
export function filterStatsFlights(flights, filters = {}, now = new Date()) {
  const list = flights || [];
  const siteValues = getSelectFilterValues(filters.siteName);
  const pilotValues = getSelectFilterValues(filters.pilotName);
  const gliderValues = getSelectFilterValues(filters.gliderName);
  const dateRange = resolveStatsDateFilter(filters.formattedDate, now);

  if (!siteValues && !pilotValues && !gliderValues && !dateRange) {
    return list.slice();
  }

  return list.filter(flight => {
    if (siteValues && siteValues.indexOf(flight.siteName) === -1) {
      return false;
    }
    if (pilotValues && pilotValues.indexOf(flight.pilotName) === -1) {
      return false;
    }
    if (gliderValues && gliderValues.indexOf(flight.gliderName) === -1) {
      return false;
    }
    if (dateRange) {
      if (dateRange.from !== null && dateRange.from !== undefined &&
        flight.dateNum < dateRange.from) {
        return false;
      }
      if (dateRange.to !== null && dateRange.to !== undefined &&
        flight.dateNum > dateRange.to) {
        return false;
      }
    }
    return true;
  });
}


function splitDateNum(dateNum) {
  const text = String(dateNum).padStart(8, '0');
  return {
    year: Number(text.slice(0, 4)),
    month: Number(text.slice(4, 6))
  };
}


/**
 * Lists the calendar months touched by an inclusive date range.
 * @param {{from: number, to: number}} range
 * @returns {Array<{year: number, month: number}>}
 */
export function getMonthsInDateRange(range) {
  if (!range || range.from === null || range.from === undefined ||
    range.to === null || range.to === undefined) {
    return [];
  }
  const from = splitDateNum(range.from);
  const to = splitDateNum(range.to);
  if (!from.year || !from.month || !to.year || !to.month) {
    return [];
  }

  const months = [];
  let year = from.year;
  let month = from.month;
  while (year < to.year || (year === to.year && month <= to.month)) {
    months.push({ year, month });
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
    if (months.length > 1200) {
      break;
    }
  }
  return months;
}
