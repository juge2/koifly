/**
 * Normalizes a string for case- and accent-insensitive matching.
 * @param {*} value
 * @returns {string}
 */
const normalize = value => String(value === null || value === undefined ? '' : value)
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase();

/**
 * Returns true when all characters of the needle appear in order in the
 * haystack. Both arguments are expected to be normalized already.
 * @param {string} haystack
 * @param {string} needle
 * @returns {boolean}
 */
const isSubsequence = (haystack, needle) => {
  let index = 0;
  for (const character of needle) {
    if (character === ' ') {
      continue;
    }
    index = haystack.indexOf(character, index);
    if (index === -1) {
      return false;
    }
    index += 1;
  }
  return true;
};

/**
 * Fuzzy-matches a search query against a label. A plain substring match wins;
 * otherwise every character of the query must appear in order in the label.
 * Spaces in the query are ignored.
 * @param {*} text
 * @param {*} query
 * @returns {boolean}
 */
export function matchesSearch(text, query) {
  const needle = normalize(query).trim();
  if (!needle) {
    return true;
  }

  const haystack = normalize(text);
  return haystack.indexOf(needle) !== -1 || isSubsequence(haystack, needle);
}

/**
 * Filters a list with {@link matchesSearch}. When at least one item contains
 * the query as a contiguous substring, only those items are returned; fuzzy
 * subsequence matches are used only as a fallback. This keeps the most
 * relevant matches on top of a broad fuzzy result.
 * @param {Array} items
 * @param {*} query
 * @param {function(*): *} [getText]
 * @returns {Array}
 */
export function filterBySearch(items, query, getText = item => item) {
  const needle = normalize(query).trim();
  if (!needle) {
    return items;
  }

  const entries = items.map(item => ({ item, text: normalize(getText(item)) }));
  const substringMatches = entries.filter(({ text }) => text.indexOf(needle) !== -1);
  if (substringMatches.length > 0) {
    return substringMatches.map(({ item }) => item);
  }

  return entries
    .filter(({ text }) => isSubsequence(text, needle))
    .map(({ item }) => item);
}
