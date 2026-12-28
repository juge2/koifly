import {
  CURRENT_PILOT_MARKER,
  clonePresetValue,
  getDefaultPresetName,
  getNextPresetId,
  normalizeViewPresets,
  resolvePresetFilters
} from './view-presets';
import {
  STATS_PANE_CATALOG,
  createDefaultStatsLayout
} from '../components/stats-views/stats-pane-catalog';
import { normalizeStatsLayout } from '../components/stats-views/stats-layout';
import { normalizeStatsFilters } from './stats-filters';
import { getApplicableStatsAggregations } from './stats-aggregation';

export const DEFAULT_STATS_VIEW_PRESET_ID = 'stats-view-default-me-this-year';
const STATS_VIEW_PRESET_ID_PREFIX = 'stats-view-preset';

export {
  CURRENT_PILOT_MARKER,
  getDefaultPresetName,
  resolvePresetFilters
};


export function createDefaultStatsViewPreset() {
  return {
    id: DEFAULT_STATS_VIEW_PRESET_ID,
    name: 'Me / This year',
    layout: createDefaultStatsLayout(),
    filters: {
      pilotName: [ CURRENT_PILOT_MARKER ],
      formattedDate: { shortcut: 'thisYearSoFar' }
    },
    aggregations: {},
    overlays: {}
  };
}


/**
 * Keeps only valid per-pane aggregation choices for known catalog panes.
 * @param {*} stored
 * @returns {object}
 */
export function normalizeStatsPaneAggregations(stored) {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) {
    return {};
  }
  const aggregations = {};
  STATS_PANE_CATALOG.forEach(pane => {
    const value = stored[pane.id];
    if (value && getApplicableStatsAggregations(pane.metric).indexOf(value) !== -1) {
      aggregations[pane.id] = value;
    }
  });
  return aggregations;
}


/**
 * Keeps only valid per-pane overlay aggregations for known chart panes.
 * @param {*} stored
 * @returns {object}
 */
export function normalizeStatsPaneOverlays(stored) {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) {
    return {};
  }
  const overlays = {};
  STATS_PANE_CATALOG.forEach(pane => {
    if (pane.chartType === 'pie') {
      return;
    }
    const values = stored[pane.id];
    if (!Array.isArray(values)) {
      return;
    }
    const allowed = getApplicableStatsAggregations(pane.metric);
    const list = [];
    values.forEach(value => {
      if (allowed.indexOf(value) !== -1 && list.indexOf(value) === -1) {
        list.push(value);
      }
    });
    if (list.length) {
      overlays[pane.id] = list;
    }
  });
  return overlays;
}


function normalizeStatsViewPreset(preset) {
  let layout;
  if (Array.isArray(preset.layout)) {
    layout = normalizeStatsLayout(preset.layout);
  } else {
    layout = createDefaultStatsLayout();
  }

  return {
    id: preset.id,
    name: typeof preset.name === 'string' && preset.name.trim() ? preset.name : 'Unnamed view',
    layout,
    filters: normalizeStatsFilters(preset.filters),
    aggregations: normalizeStatsPaneAggregations(preset.aggregations),
    overlays: normalizeStatsPaneOverlays(preset.overlays)
  };
}


/**
 * Returns stored stats view presets, seeding the default Me / This year preset
 * only when the setting has never existed. An empty array is preserved so
 * deleting the default preset is permanent.
 * @param {*} stored
 * @returns {Array}
 */
export function normalizeStatsViewPresets(stored) {
  return normalizeViewPresets(stored, {
    createDefault: createDefaultStatsViewPreset,
    normalize: normalizeStatsViewPreset
  });
}


function markCurrentPilot(filters, currentPilotName) {
  if (!currentPilotName || !filters || !filters.pilotName) {
    return;
  }
  if (Array.isArray(filters.pilotName)) {
    filters.pilotName = filters.pilotName.map(value => (
      value === currentPilotName ? CURRENT_PILOT_MARKER : value
    ));
  } else if (filters.pilotName === currentPilotName) {
    filters.pilotName = CURRENT_PILOT_MARKER;
  }
}


/**
 * Builds a serializable preset snapshot from the current dashboard state.
 * The current pilot in the pilot filter is stored as a dynamic marker.
 * @param {object} options
 * @returns {object}
 */
export function buildStatsViewPreset({
  id,
  name,
  layout,
  filters,
  aggregations,
  overlays,
  currentPilotName
}) {
  const clonedFilters = clonePresetValue(filters) || {};
  markCurrentPilot(clonedFilters, currentPilotName);

  return {
    id,
    name,
    layout: Array.isArray(layout) ? layout.map(item => Object.assign({}, item)) : createDefaultStatsLayout(),
    filters: normalizeStatsFilters(clonedFilters),
    aggregations: normalizeStatsPaneAggregations(aggregations),
    overlays: normalizeStatsPaneOverlays(overlays)
  };
}


export function getNextStatsViewPresetId(presets) {
  return getNextPresetId(presets, STATS_VIEW_PRESET_ID_PREFIX);
}

