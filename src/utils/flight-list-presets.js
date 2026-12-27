import {
  CURRENT_PILOT_MARKER,
  clonePresetValue,
  getDefaultPresetName,
  getNextPresetId as getNextGenericPresetId,
  normalizeViewPresets,
  resolvePresetFilters
} from './view-presets';

export const DEFAULT_FLIGHT_LIST_PRESET_ID = 'flight-list-default-me-this-year';
const FLIGHT_LIST_PRESET_ID_PREFIX = 'flight-list-preset';

export {
  CURRENT_PILOT_MARKER,
  getDefaultPresetName,
  resolvePresetFilters
};


export function createDefaultFlightListPreset() {
  return {
    id: DEFAULT_FLIGHT_LIST_PRESET_ID,
    name: 'Me / This year',
    hiddenColumns: null,
    columnOrder: [],
    columnFilters: {
      formattedDate: { shortcut: 'thisYearSoFar' },
      pilotName: [ CURRENT_PILOT_MARKER ]
    }
  };
}


function normalizeFlightListPreset(preset) {
  return {
    id: preset.id,
    name: typeof preset.name === 'string' && preset.name.trim() ? preset.name : 'Unnamed view',
    hiddenColumns: Array.isArray(preset.hiddenColumns) ? preset.hiddenColumns.slice() : null,
    columnOrder: Array.isArray(preset.columnOrder) ? preset.columnOrder.slice() : [],
    columnFilters: clonePresetValue(preset.columnFilters) || {}
  };
}


/**
 * Returns stored presets, seeding the default Me / This year preset only when
 * the setting has never existed. An empty array is preserved so deleting the
 * default preset is permanent.
 * @param {*} stored
 * @returns {Array}
 */
export function normalizeFlightListPresets(stored) {
  return normalizeViewPresets(stored, {
    createDefault: createDefaultFlightListPreset,
    normalize: normalizeFlightListPreset
  });
}


/**
 * Builds a serializable preset snapshot from the current list view.
 * @param {object} options
 * @returns {object}
 */
export function buildFlightListPreset({ id, name, hiddenColumns, columnOrder, columnFilters }) {
  return {
    id,
    name,
    hiddenColumns: Array.isArray(hiddenColumns) ? hiddenColumns.slice() : null,
    columnOrder: Array.isArray(columnOrder) ? columnOrder.slice() : [],
    columnFilters: clonePresetValue(columnFilters) || {}
  };
}


export function getNextPresetId(presets) {
  return getNextGenericPresetId(presets, FLIGHT_LIST_PRESET_ID_PREFIX);
}
