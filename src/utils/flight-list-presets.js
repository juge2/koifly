export const CURRENT_PILOT_MARKER = '__current_pilot__';
export const DEFAULT_FLIGHT_LIST_PRESET_ID = 'flight-list-default-me-this-year';

const cloneValue = value => {
  if (value === undefined || value === null) {
    return value;
  }
  return JSON.parse(JSON.stringify(value));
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


/**
 * Returns stored presets, seeding the default Me / This year preset only when
 * the setting has never existed. An empty array is preserved so deleting the
 * default preset is permanent.
 * @param {*} stored
 * @returns {Array}
 */
export function normalizeFlightListPresets(stored) {
  if (!Array.isArray(stored)) {
    return [ createDefaultFlightListPreset() ];
  }

  return stored
    .filter(preset => preset && typeof preset === 'object' && typeof preset.id === 'string')
    .map(preset => ({
      id: preset.id,
      name: typeof preset.name === 'string' && preset.name.trim() ? preset.name : 'Unnamed view',
      hiddenColumns: Array.isArray(preset.hiddenColumns) ? preset.hiddenColumns.slice() : null,
      columnOrder: Array.isArray(preset.columnOrder) ? preset.columnOrder.slice() : [],
      columnFilters: cloneValue(preset.columnFilters) || {}
    }));
}


/**
 * Resolves preset-specific dynamic markers into concrete filter values.
 * @param {object} filters
 * @param {string} [currentPilotName]
 * @returns {object}
 */
export function resolvePresetFilters(filters, currentPilotName) {
  const resolved = {};

  Object.keys(filters || {}).forEach(key => {
    const value = filters[key];
    if (Array.isArray(value)) {
      const values = value
        .map(item => (item === CURRENT_PILOT_MARKER ? currentPilotName : item))
        .filter(item => item !== CURRENT_PILOT_MARKER && item !== undefined && item !== null);
      if (values.length) {
        resolved[key] = values;
      }
    } else if (value === CURRENT_PILOT_MARKER) {
      if (currentPilotName) {
        resolved[key] = currentPilotName;
      }
    } else {
      resolved[key] = cloneValue(value);
    }
  });

  return resolved;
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
    columnFilters: cloneValue(columnFilters) || {}
  };
}


export function getNextPresetId(presets) {
  const used = {};
  (presets || []).forEach(preset => {
    used[preset.id] = true;
  });
  let index = 1;
  while (used[`flight-list-preset-${index}`]) {
    index += 1;
  }
  return `flight-list-preset-${index}`;
}


export function getDefaultPresetName(presets) {
  const used = {};
  (presets || []).forEach(preset => {
    used[preset.name] = true;
  });
  let index = 1;
  while (used[`View ${index}`]) {
    index += 1;
  }
  return `View ${index}`;
}
