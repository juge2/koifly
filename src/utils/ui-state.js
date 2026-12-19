export const UI_STATE_VIEW_MODES = ['desktop', 'mobile'];
export const MAX_UI_STATE_JSON_LENGTH = 200000;


function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}


/**
 * Parses and normalizes the stored pilot UI state object.
 * @param {*} value
 * @returns {{version: number, desktop?: object, mobile?: object}|null}
 */
export function parseUiState(value) {
  let state = value;
  if (typeof state === 'string') {
    try {
      state = JSON.parse(state);
    } catch (e) {
      return null;
    }
  }

  if (!isPlainObject(state)) {
    return null;
  }

  const normalized = { version: 1 };
  UI_STATE_VIEW_MODES.forEach(mode => {
    if (isPlainObject(state[mode])) {
      normalized[mode] = Object.assign({}, state[mode]);
    }
  });
  return normalized;
}


/**
 * @param {*} mode
 * @returns {boolean}
 */
export function isValidUiStateMode(mode) {
  return UI_STATE_VIEW_MODES.indexOf(mode) !== -1;
}


/**
 * @param {*} state
 * @returns {string|null} - validation error or null
 */
export function validateUiStateForMode(state) {
  if (!isPlainObject(state)) {
    return 'UI state must be an object.';
  }

  try {
    if (JSON.stringify(state).length > MAX_UI_STATE_JSON_LENGTH) {
      return 'UI state is too large.';
    }
  } catch (e) {
    return 'UI state must be JSON serializable.';
  }

  return null;
}


/**
 * Merges one view mode's state into the pilot's existing UI state.
 * @param {*} existing
 * @param {'desktop'|'mobile'} mode
 * @param {object} state
 * @returns {{version: number, desktop?: object, mobile?: object}}
 */
export function mergeUiStateMode(existing, mode, state) {
  const current = parseUiState(existing) || { version: 1 };
  current.version = 1;
  current[mode] = Object.assign({}, state);
  return current;
}
