import uiStateService from '../services/ui-state-service';


export const FLIGHT_SECTION_ORDER_STORAGE_KEY = 'koifly-flight-sections-order';

export const DEFAULT_FLIGHT_SECTION_ORDER = [
  'baseStats',
  'inflightNotes',
  'media',
  'xcScore',
  'thermals',
  'circles',
  'map',
  'charts'
];


/**
 * Keeps known section keys in their stored order and appends missing keys.
 * @param {*} order
 * @returns {Array<string>}
 */
export function normalizeFlightSectionOrder(order) {
  const result = [];
  if (Array.isArray(order)) {
    order.forEach(key => {
      if (typeof key === 'string' &&
        DEFAULT_FLIGHT_SECTION_ORDER.indexOf(key) !== -1 &&
        result.indexOf(key) === -1
      ) {
        result.push(key);
      }
    });
  }

  DEFAULT_FLIGHT_SECTION_ORDER.forEach(key => {
    if (result.indexOf(key) === -1) {
      if (key === 'media') {
        const notesIndex = result.indexOf('inflightNotes');
        if (notesIndex !== -1) {
          result.splice(notesIndex + 1, 0, key);
          return;
        }
      }
      result.push(key);
    }
  });

  return result;
}


/**
 * @returns {Array<string>}
 */
export function readFlightSectionOrder() {
  const stored = uiStateService.getSetting('flightSectionsOrder', null);
  if (stored) {
    return normalizeFlightSectionOrder(stored);
  }
  return DEFAULT_FLIGHT_SECTION_ORDER.slice();
}


/**
 * @param {Array<string>} order
 */
export function writeFlightSectionOrder(order) {
  uiStateService.setSetting('flightSectionsOrder', normalizeFlightSectionOrder(order));
}


/**
 * Moves one section key to the target section key's position, matching the
 * drag-and-drop behavior of the columns and note lists.
 * @param {Array<string>} order
 * @param {string} fromKey
 * @param {string} targetKey
 * @returns {Array<string>}
 */
export function reorderFlightSectionOrder(order, fromKey, targetKey) {
  const normalized = normalizeFlightSectionOrder(order);
  const fromIndex = normalized.indexOf(fromKey);
  const targetIndex = normalized.indexOf(targetKey);
  if (fromIndex === -1 || targetIndex === -1 || fromIndex === targetIndex) {
    return normalized;
  }

  const result = normalized.slice();
  const moved = result.splice(fromIndex, 1)[0];
  result.splice(targetIndex, 0, moved);
  return result;
}
