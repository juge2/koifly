import {
  STATS_PANE_CATALOG,
  createDefaultStatsLayout,
  getStatsPane
} from './stats-pane-catalog';


export const STATS_GRID_COLS = 12;
export const STATS_GRID_MAX_COLS = 48;
export const STATS_MOBILE_VIEWPORT_QUERY = '(max-width: 729px)';
export const STATS_DEFAULT_CONTENT_WIDTH = 1000;
export const STATS_GRID_MARGIN = 12;
const CONTENT_SIDE_MARGIN = 40;
const MIN_PANE_WIDTH = 2;
const MIN_PANE_HEIGHT = 2;
const MAX_PANE_HEIGHT = 24;


function toGridInt(value, fallback) {
  const number = Number(value);
  if (!isFinite(number)) {
    return fallback;
  }
  return Math.round(number);
}

function buildCatalogMap(catalog) {
  const map = {};
  (catalog || STATS_PANE_CATALOG).forEach(pane => {
    map[pane.id] = pane;
  });
  return map;
}

function sanitizeLayoutItem(item, catalogMap, seenIds) {
  if (!item || typeof item !== 'object') {
    return null;
  }

  const id = typeof item.i === 'string' ? item.i : item.paneId;
  if (!id || seenIds[id] || !catalogMap[id]) {
    return null;
  }

  const pane = catalogMap[id];
  const defaultSize = pane.defaultSize || { w: 6, h: 4 };
  const width = Math.max(
    MIN_PANE_WIDTH,
    Math.min(STATS_GRID_MAX_COLS, toGridInt(item.w, defaultSize.w))
  );
  const height = Math.max(
    MIN_PANE_HEIGHT,
    Math.min(MAX_PANE_HEIGHT, toGridInt(item.h, defaultSize.h))
  );
  const x = Math.max(0, Math.min(STATS_GRID_MAX_COLS - width, toGridInt(item.x, 0)));
  const y = Math.max(0, toGridInt(item.y, 0));

  seenIds[id] = true;
  return { i: id, x, y, w: width, h: height };
}


/**
 * Normalizes a stored stats layout. A missing/non-array setting seeds the
 * default layout; an empty array is preserved so removing every pane sticks.
 * Entries for panes no longer in the catalog are dropped.
 * @param {*} stored
 * @param {Array} [catalog]
 * @returns {Array}
 */
export function normalizeStatsLayout(stored, catalog = STATS_PANE_CATALOG) {
  if (!Array.isArray(stored)) {
    return createDefaultStatsLayout();
  }

  const catalogMap = buildCatalogMap(catalog);
  const seenIds = {};
  return stored
    .map(item => sanitizeLayoutItem(item, catalogMap, seenIds))
    .filter(Boolean);
}


/**
 * Adds a catalog pane below the current layout. Returns the layout unchanged
 * if the pane is unknown or already present.
 * @param {Array} layout
 * @param {string} paneId
 * @param {Array} [catalog]
 * @returns {Array}
 */
export function addStatsPane(layout, paneId, catalog = STATS_PANE_CATALOG) {
  const current = Array.isArray(layout) ? layout : [];
  if (current.some(item => item.i === paneId)) {
    return current;
  }

  const pane = getStatsPane(paneId, catalog);
  if (!pane) {
    return current;
  }

  const size = pane.defaultSize || { w: 6, h: 4 };
  const bottom = current.reduce(
    (max, item) => Math.max(max, (item.y || 0) + (item.h || 0)),
    0
  );

  return current.concat([ {
    i: pane.id,
    x: 0,
    y: bottom,
    w: Math.max(MIN_PANE_WIDTH, Math.min(STATS_GRID_MAX_COLS, size.w)),
    h: Math.max(MIN_PANE_HEIGHT, Math.min(MAX_PANE_HEIGHT, size.h))
  } ]);
}


export function removeStatsPane(layout, paneId) {
  return (Array.isArray(layout) ? layout : []).filter(item => item.i !== paneId);
}


/**
 * Flattens a desktop layout into a single-column stack for touch devices.
 * @param {Array} layout
 * @returns {Array}
 */
export function buildMobileStatsLayout(layout) {
  const sorted = (Array.isArray(layout) ? layout : [])
    .slice()
    .sort((a, b) => (a.y - b.y) || (a.x - b.x));

  let y = 0;
  return sorted.map(item => {
    const mobileItem = { i: item.i, x: 0, y, w: 1, h: item.h || 4 };
    y += mobileItem.h;
    return mobileItem;
  });
}


export function areStatsLayoutsEqual(left, right) {
  const a = Array.isArray(left) ? left : [];
  const b = Array.isArray(right) ? right : [];
  if (a.length !== b.length) {
    return false;
  }

  const byId = {};
  a.forEach(item => {
    byId[item.i] = item;
  });

  return b.every(item => {
    const other = byId[item.i];
    return Boolean(other) &&
      other.x === item.x &&
      other.y === item.y &&
      other.w === item.w &&
      other.h === item.h;
  });
}


/**
 * Computes the fixed stats grid column geometry for the current viewport.
 * The default dashboard occupies the same default content width as other
 * pages (12 base columns); panes may be resized wider within the available
 * viewport width, and the white content card follows the layout width.
 * @param {number} viewportWidth - layout viewport width in CSS px
 * @param {boolean} isLargeViewport - whether viewport is >= large breakpoint
 * @returns {object}
 */
export function getStatsGridMetrics(viewportWidth, isLargeViewport = true) {
  const width = Number(viewportWidth) > 0 ? Number(viewportWidth) : 1024;
  const defaultContentWidth = isLargeViewport
    ? Math.min(STATS_DEFAULT_CONTENT_WIDTH, width)
    : Math.min(STATS_DEFAULT_CONTENT_WIDTH, Math.max(0, width - CONTENT_SIDE_MARGIN));
  const defaultGridWidth = Math.max(1, defaultContentWidth - 2 * STATS_GRID_MARGIN);
  const maxContentWidth = Math.max(defaultContentWidth, Math.max(0, width - CONTENT_SIDE_MARGIN));
  const maxGridWidth = Math.max(defaultGridWidth, maxContentWidth - 2 * STATS_GRID_MARGIN);
  const columnWidth = Math.max(
    1,
    (defaultGridWidth - STATS_GRID_MARGIN * (STATS_GRID_COLS - 1)) / STATS_GRID_COLS
  );
  const maxCols = Math.max(
    STATS_GRID_COLS,
    Math.floor((maxGridWidth + STATS_GRID_MARGIN) / (columnWidth + STATS_GRID_MARGIN))
  );

  return {
    defaultContentWidth,
    defaultGridWidth,
    maxContentWidth,
    maxGridWidth,
    columnWidth,
    maxCols
  };
}


/**
 * Returns the pixel width of the grid for a layout's rightmost used column.
 * Default layouts use 12 base columns; wider layouts extend the white card
 * (capped to the available viewport width) and shrink back when narrowed.
 * @param {number} usedCols
 * @param {object} metrics
 * @returns {number}
 */
export function getStatsGridWidth(usedCols, metrics) {
  const cols = Math.max(1, Math.min(metrics.maxCols, Number(usedCols) || 0));
  const gridWidth = cols * metrics.columnWidth + (cols - 1) * STATS_GRID_MARGIN;
  return Math.max(metrics.defaultGridWidth, Math.min(metrics.maxGridWidth, gridWidth));
}


export function isStatsMobileViewport() {
  try {
    if (typeof window !== 'undefined') {
      if (typeof window.matchMedia === 'function') {
        return window.matchMedia(STATS_MOBILE_VIEWPORT_QUERY).matches;
      }
      if (typeof window.innerWidth === 'number') {
        return window.innerWidth <= 729;
      }
    }
  } catch (e) { /* ignore */ }
  return false;
}
