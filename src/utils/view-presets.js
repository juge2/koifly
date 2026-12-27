export const CURRENT_PILOT_MARKER = '__current_pilot__';


/**
 * Deep-clones a JSON-serializable value so preset snapshots never share
 * mutable references with live view state.
 * @param {*} value
 * @returns {*}
 */
export function clonePresetValue(value) {
  if (value === undefined || value === null) {
    return value;
  }
  return JSON.parse(JSON.stringify(value));
}


/**
 * Returns stored view presets, seeding the default preset only when the
 * setting has never existed. An empty array is preserved so deleting the
 * default preset is permanent.
 * @param {*} stored
 * @param {object} options
 * @param {function(): object} options.createDefault
 * @param {function(object): object} options.normalize
 * @returns {Array}
 */
export function normalizeViewPresets(stored, { createDefault, normalize }) {
  if (!Array.isArray(stored)) {
    return [ createDefault() ];
  }

  return stored
    .filter(preset => preset && typeof preset === 'object' && typeof preset.id === 'string')
    .map(preset => normalize(preset));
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
      resolved[key] = clonePresetValue(value);
    }
  });

  return resolved;
}


/**
 * Returns the next unused preset id for the given prefix.
 * @param {Array} presets
 * @param {string} [prefix]
 * @returns {string}
 */
export function getNextPresetId(presets, prefix = 'view-preset') {
  const used = {};
  (presets || []).forEach(preset => {
    used[preset.id] = true;
  });
  let index = 1;
  while (used[`${prefix}-${index}`]) {
    index += 1;
  }
  return `${prefix}-${index}`;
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
