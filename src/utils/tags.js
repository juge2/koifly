export const MAX_TAGS = 20;
export const MAX_TAG_LENGTH = 30;


/**
 * Turns stored/csv input into a tag list.
 * Accepts arrays, JSON strings and comma/semicolon separated values.
 * @param {*} value
 * @returns {Array<string>}
 */
export function parseTags(value) {
  if (Array.isArray(value)) {
    return value;
  }

  if (typeof value !== 'string') {
    return [];
  }

  const text = value.trim();
  if (!text) {
    return [];
  }

  if (text.charAt(0) === '[') {
    try {
      const parsed = JSON.parse(text);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) { /* fall through to delimiter splitting */ }
  }

  return text.split(/[;,]/);
}


/**
 * Normalizes tags: trims, collapses whitespace, removes empties and removes
 * case-insensitive duplicates while keeping the first typed casing.
 * @param {*} value
 * @returns {Array<string>}
 */
export function normalizeTags(value) {
  const seen = {};
  const tags = [];

  parseTags(value).forEach(tag => {
    if (typeof tag !== 'string') {
      return;
    }

    const trimmed = tag.trim().replace(/\s+/g, ' ');
    if (!trimmed) {
      return;
    }

    const key = trimmed.toLowerCase();
    if (seen[key]) {
      return;
    }

    seen[key] = true;
    tags.push(trimmed);
  });

  return tags;
}


/**
 * @param {*} value
 * @returns {string|null} - validation error or null when valid
 */
export function validateTags(value) {
  const tags = normalizeTags(value);

  if (tags.length > MAX_TAGS) {
    return `Tags cannot have more than ${MAX_TAGS} items.`;
  }

  if (tags.some(tag => tag.length > MAX_TAG_LENGTH)) {
    return `Each tag must be at most ${MAX_TAG_LENGTH} characters long.`;
  }

  return null;
}


/**
 * @param {Array<string>} tags
 * @returns {string}
 */
export function formatTags(tags) {
  return normalizeTags(tags).join(', ');
}
