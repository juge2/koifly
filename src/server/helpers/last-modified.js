const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|[+-]\d{2}:\d{2})$/;
const MAX_LAST_MODIFIED_LENGTH = 40;
const MAX_MONTH = 12;
const MAX_HOUR = 23;
const MAX_MINUTE = 59;
const MAX_SECOND = 59;


function isValidCalendarDate(year, month, day) {
  if (month < 1 || month > MAX_MONTH || day < 1) {
    return false;
  }
  const lastDay = new Date(0);
  lastDay.setUTCFullYear(year, month, 0);
  return day <= lastDay.getUTCDate();
}


/**
 * Validates and normalizes a client supplied lastModified value.
 * Invalid values are treated as a full reload instead of being passed to the
 * database.
 * @param {*} value
 * @returns {Date|null}
 */
export function normalizeLastModified(value) {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : new Date(value.getTime());
  }

  if (typeof value !== 'string') {
    return null;
  }

  const text = value.trim();
  if (!text || text.length > MAX_LAST_MODIFIED_LENGTH) {
    return null;
  }

  const match = text.match(ISO_DATE_PATTERN);
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  const offset = match[8];

  if (!isValidCalendarDate(year, month, day) ||
    hour > MAX_HOUR || minute > MAX_MINUTE || second > MAX_SECOND
  ) {
    return null;
  }

  if (offset !== 'Z') {
    const offsetHour = Number(offset.slice(1, 3));
    const offsetMinute = Number(offset.slice(4, 6));
    if (offsetHour > MAX_HOUR || offsetMinute > MAX_MINUTE) {
      return null;
    }
  }

  const timestamp = Date.parse(text);
  return Number.isFinite(timestamp) ? new Date(timestamp) : null;
}


/**
 * Parses the lastModified value from a GET query string. Historically the
 * value could be sent either raw or JSON encoded, so both forms are accepted.
 * @param {*} value
 * @returns {Date|null}
 */
export function parseLastModifiedQuery(value) {
  if (typeof value !== 'string') {
    return null;
  }

  const text = value.trim();
  if (!text) {
    return null;
  }

  if (text.charAt(0) === '"') {
    try {
      return normalizeLastModified(JSON.parse(text));
    } catch (error) {
      return null;
    }
  }

  return normalizeLastModified(text);
}


export default normalizeLastModified;
