import {
  CURRENT_PILOT_MARKER,
  clonePresetValue,
  getDefaultPresetName,
  getNextPresetId as getNextGenericPresetId,
  normalizeViewPresets,
  resolvePresetFilters
} from './view-presets';

export const DEFAULT_FLIGHT_LIST_PRESET_ID = 'flight-list-default-me-this-year';
export const FLIGHT_LIST_SCOPES = ['own', 'groups', 'public'];
const FLIGHT_LIST_PRESET_ID_PREFIX = 'flight-list-preset';
const DEFAULT_SCOPE = 'own';


function normalizeScope(scope) {
  return FLIGHT_LIST_SCOPES.indexOf(scope) !== -1 ? scope : DEFAULT_SCOPE;
}


function normalizePresetId(value) {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}

export {
  CURRENT_PILOT_MARKER,
  getDefaultPresetName,
  resolvePresetFilters
};


export function createDefaultFlightListPreset() {
  return {
    id: DEFAULT_FLIGHT_LIST_PRESET_ID,
    name: 'Me / This year',
    scope: 'own',
    groupId: null,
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
    scope: normalizeScope(preset.scope),
    groupId: normalizePresetId(preset.groupId),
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
export function buildFlightListPreset({
  id,
  name,
  scope,
  groupId,
  hiddenColumns,
  columnOrder,
  columnFilters
}) {
  return {
    id,
    name,
    scope: normalizeScope(scope),
    groupId: normalizePresetId(groupId),
    hiddenColumns: Array.isArray(hiddenColumns) ? hiddenColumns.slice() : null,
    columnOrder: Array.isArray(columnOrder) ? columnOrder.slice() : [],
    columnFilters: clonePresetValue(columnFilters) || {}
  };
}


export function normalizeFlightListScope(scope) {
  return normalizeScope(scope);
}


export function normalizeFlightListFilterId(value) {
  return normalizePresetId(value);
}


export function getNextPresetId(presets) {
  return getNextGenericPresetId(presets, FLIGHT_LIST_PRESET_ID_PREFIX);
}
