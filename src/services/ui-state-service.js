import ajaxService from './ajax-service';
import { parseUiState } from '../utils/ui-state';


const MOBILE_VIEWPORT_QUERY = '(max-width: 729px)';
const SAVE_DEBOUNCE_MS = 250;
const LEGACY_OWNER_KEY = 'koifly-ui-state-legacy-owner';

// Old localStorage keys read once to migrate preferences into pilots.uiState.
// No new preference values are written to localStorage.
const LEGACY_SETTINGS = {
  flightListFilters: { key: 'koifly-flight-column-filters', kind: 'json' },
  flightListHiddenColumns: { key: 'koifly-flight-hidden-columns', kind: 'json' },
  flightListColumnOrder: { key: 'koifly-flight-column-order', kind: 'json' },
  flightListSorting: { key: 'koifly-flight-sorting', kind: 'json' },
  flightListFilterCollapsed: { key: 'koifly-flight-filter-collapsed', kind: 'boolean', storage: 'session' },
  gliderListFilters: { key: 'koifly-glider-column-filters', kind: 'json' },
  gliderListHiddenColumns: { key: 'koifly-glider-hidden-columns', kind: 'json' },
  gliderListColumnOrder: { key: 'koifly-glider-column-order', kind: 'json' },
  gliderListSorting: { key: 'koifly-glider-sorting', kind: 'json' },
  siteListFilters: { key: 'koifly-site-column-filters', kind: 'json' },
  siteListSorting: { key: 'koifly-site-sorting', kind: 'json' },
  flightSectionsCollapsed: { key: 'koifly-flight-sections-collapsed', kind: 'json' },
  flightSectionsOrder: { key: 'koifly-flight-sections-order', kind: 'json' },
  mapProvider: { key: 'koifly-flight-map-provider', kind: 'string' },
  mapStatsVisible: {
    key: 'koifly-map-stats-visible',
    legacyKeys: [ 'koifly-cesium-stats-visible' ],
    kind: 'boolean'
  },
  cesiumMapStyle: { key: 'koifly-cesium-map-style', kind: 'string' },
  cesiumFullTrack: { key: 'koifly-cesium-full-track', kind: 'boolean' }
};


let pilotId = null;
let state = null;
let saveTimer = null;
let pendingModes = {};
let legacyMigrationPending = false;


function getViewMode() {
  try {
    if (typeof window !== 'undefined') {
      if (typeof window.matchMedia === 'function') {
        return window.matchMedia(MOBILE_VIEWPORT_QUERY).matches ? 'mobile' : 'desktop';
      }
      if (typeof window.innerWidth === 'number') {
        return window.innerWidth <= 729 ? 'mobile' : 'desktop';
      }
    }
  } catch (e) { /* ignore */ }
  return 'desktop';
}


function getStorage(definition) {
  try {
    return definition.storage === 'session' ? window.sessionStorage : window.localStorage;
  } catch (e) {
    return null;
  }
}


function cloneValue(value) {
  return JSON.parse(JSON.stringify(value));
}


function readLegacyValue(name) {
  const definition = LEGACY_SETTINGS[name];
  const storage = definition && getStorage(definition);
  if (!storage) {
    return { found: false, value: undefined };
  }

  try {
    let raw = storage.getItem(definition.key);
    if (raw === null && definition.legacyKeys) {
      for (let i = 0; i < definition.legacyKeys.length; i++) {
        raw = storage.getItem(definition.legacyKeys[i]);
        if (raw !== null) {
          break;
        }
      }
    }
    if (raw === null) {
      return { found: false, value: undefined };
    }

    if (definition.kind === 'json') {
      return { found: true, value: JSON.parse(raw) };
    }
    if (definition.kind === 'boolean') {
      return { found: true, value: raw === 'true' };
    }
    return { found: true, value: raw };
  } catch (e) {
    return { found: false, value: undefined };
  }
}


function buildLegacySnapshot() {
  const snapshot = {};
  let hasValue = false;

  Object.keys(LEGACY_SETTINGS).forEach(name => {
    const value = readLegacyValue(name);
    if (value.found) {
      snapshot[name] = value.value;
      hasValue = true;
    }
  });

  return hasValue ? snapshot : null;
}


function setLegacyOwner(ownerId) {
  try {
    window.localStorage.setItem(LEGACY_OWNER_KEY, String(ownerId));
  } catch (e) { /* ignore */ }
}


function getLegacyOwner() {
  try {
    return window.localStorage.getItem(LEGACY_OWNER_KEY);
  } catch (e) {
    return null;
  }
}


function clearLegacyStorage() {
  Object.keys(LEGACY_SETTINGS).forEach(name => {
    const definition = LEGACY_SETTINGS[name];
    const storage = getStorage(definition);
    if (!storage) {
      return;
    }
    try {
      storage.removeItem(definition.key);
      if (definition.legacyKeys) {
        definition.legacyKeys.forEach(key => storage.removeItem(key));
      }
    } catch (e) { /* ignore */ }
  });
  try {
    window.localStorage.removeItem(LEGACY_OWNER_KEY);
  } catch (e) { /* ignore */ }
}


function flushPendingSaves() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }

  const modes = Object.keys(pendingModes);
  pendingModes = {};
  if (!modes.length || pilotId === null || pilotId === undefined || !state) {
    return Promise.resolve();
  }

  const requests = modes.map(mode => {
    const modeState = state[mode] ? cloneValue(state[mode]) : {};
    return ajaxService
      .post('/api/ui-state', { mode, state: modeState })
      .then(() => true)
      .catch(() => false);
  });

  return Promise.all(requests).then(results => {
    if (legacyMigrationPending && results.every(Boolean)) {
      legacyMigrationPending = false;
      clearLegacyStorage();
    }
  });
}


function scheduleSave(mode) {
  if (pilotId === null || pilotId === undefined) {
    return;
  }
  pendingModes[mode] = true;
  if (saveTimer) {
    clearTimeout(saveTimer);
  }
  saveTimer = setTimeout(() => {
    saveTimer = null;
    flushPendingSaves();
  }, SAVE_DEBOUNCE_MS);
}


function migrateLegacySettings() {
  const owner = getLegacyOwner();
  if (owner && String(owner) !== String(pilotId)) {
    return false;
  }

  const snapshot = buildLegacySnapshot();
  if (!snapshot) {
    return false;
  }

  setLegacyOwner(pilotId);
  state = {
    version: 1,
    desktop: cloneValue(snapshot),
    mobile: cloneValue(snapshot)
  };
  legacyMigrationPending = true;
  scheduleSave('desktop');
  scheduleSave('mobile');
  return true;
}


function initializeFromWindow() {
  if (typeof window === 'undefined') {
    return;
  }
  const injected = window.__KOIFLY_INITIAL_UI_STATE__;
  if (!injected || typeof injected !== 'object') {
    return;
  }
  if (injected.pilotId !== null && injected.pilotId !== undefined) {
    pilotId = injected.pilotId;
  }
  const parsed = parseUiState(injected.uiState);
  if (parsed) {
    state = parsed;
  }
}

initializeFromWindow();


const uiStateService = {
  getViewMode,

  /**
   * Hydrates the pilot's saved state once, or migrates legacy localStorage
   * preferences belonging to this pilot.
   * @param {object|null} pilot
   */
  setPilot(pilot) {
    if (!pilot || pilot.id === undefined || pilot.id === null) {
      this.reset();
      return;
    }

    if (pilotId !== null && String(pilotId) !== String(pilot.id)) {
      this.reset();
    }
    pilotId = pilot.id;

    if (state) {
      return;
    }

    const parsed = parseUiState(pilot.uiState);
    if (parsed) {
      state = parsed;
      return;
    }

    const legacyOwner = getLegacyOwner();
    if (legacyOwner && String(legacyOwner) !== String(pilotId)) {
      // Do not migrate another pilot's legacy browser preferences.
      state = { version: 1 };
      return;
    }
    migrateLegacySettings();
  },

  /**
   * @param {string} name
   * @param {*} [defaultValue]
   * @returns {*}
   */
  getSetting(name, defaultValue) {
    const mode = getViewMode();
    if (state) {
      const modeState = state[mode];
      if (modeState && Object.prototype.hasOwnProperty.call(modeState, name)) {
        return modeState[name];
      }
      return defaultValue;
    }

    const legacy = readLegacyValue(name);
    return legacy.found ? legacy.value : defaultValue;
  },

  /**
   * Saves a preference for the active view mode.
   * @param {string} name
   * @param {*} value
   */
  setSetting(name, value) {
    const mode = getViewMode();

    if (!state) {
      if (pilotId === null || pilotId === undefined || !migrateLegacySettings()) {
        state = { version: 1 };
      }
    }

    if (!state[mode] || typeof state[mode] !== 'object') {
      state[mode] = {};
    }
    state[mode][name] = value;
    scheduleSave(mode);
  },

  /**
   * Persists pending changes immediately.
   * @returns {Promise}
   */
  flush() {
    return flushPendingSaves();
  },

  /**
   * Drops in-memory state. Legacy localStorage keys can be cleared when the
   * pilot explicitly logs out.
   * @param {{clearLocal?: boolean}} [options]
   */
  reset(options = {}) {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    pendingModes = {};
    state = null;
    pilotId = null;
    legacyMigrationPending = false;

    if (options.clearLocal) {
      clearLegacyStorage();
    }
  }
};


export default uiStateService;
