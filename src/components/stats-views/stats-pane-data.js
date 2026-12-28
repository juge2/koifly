import Altitude from '../../utils/altitude';
import chartService from '../../services/chart-service';
import { isDateShortcutValue } from '../../utils/date-filter-shortcuts';
import Distance from '../../utils/distance';
import Util from '../../utils/util';
import {
  aggregateFlightsStats,
  getApplicableStatsAggregations,
  getAggregatedValue,
  getBucketKey,
  getSeriesStats,
  getStatsAggregationLabel
} from '../../utils/stats-aggregation';
import {
  dateToNum,
  filterStatsFlights,
  getMonthsInDateRange,
  getSelectFilterValues,
  resolveStatsDateFilter
} from '../../utils/stats-filters';


export const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const HOUR_LABELS = [];
for (let hour = 0; hour < 24; hour += 1) {
  HOUR_LABELS.push(hour);
}
const ALTITUDE_BUCKET_METERS = 200;

function pad2(value) {
  return value < 10 ? `0${value}` : String(value);
}

function readValue(stats, metric, aggregation) {
  const value = getAggregatedValue(stats, metric, aggregation);
  if (value === null || value === undefined || isNaN(value)) {
    return 0;
  }
  return value;
}

function getMonthDateRange(year, month) {
  const lastDay = Util.getDaysInMonth(year, month);
  return {
    from: year * 10000 + month * 100 + 1,
    to: year * 10000 + month * 100 + lastDay
  };
}

function getYearDateRange(year) {
  return {
    from: year * 10000 + 101,
    to: year * 10000 + 1231
  };
}

function buildCategoryRanges(categoryInfo) {
  const ranges = {};
  if (!categoryInfo.ranges) {
    return ranges;
  }
  categoryInfo.categories.forEach((category, index) => {
    if (categoryInfo.ranges[index]) {
      ranges[category] = categoryInfo.ranges[index];
    }
  });
  return ranges;
}


function formatOneDecimal(value) {
  const rounded = Math.round(Number(value) * 10) / 10;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}


/**
 * Formats a raw stat value for tooltips and pie/chart labels.
 * @param {string} metric
 * @param {number} value
 * @returns {string}
 */
export function formatStatsValue(metric, value) {
  if (value === null || value === undefined || isNaN(Number(value))) {
    return '–';
  }
  const number = Number(value);

  switch (metric) {
    case 'airtime':
      return Util.formatTime(Math.round(number)) || '0 min';
    case 'towTime':
      return Util.formatDuration(number) || '0 s';
    case 'maxAltitude':
    case 'altitudeAboveLaunch':
    case 'altitudeGain':
    case 'thermalGainAvg':
    case 'thermalGainMax':
    case 'towClimb':
      return `${formatOneDecimal(number)} ${Altitude.getUserAltitudeUnitShort()}`;
    case 'xcDistance':
      return `${formatOneDecimal(number)} ${Distance.getUserDistanceUnitShort()}`;
    default:
      return formatOneDecimal(number);
  }
}


/**
 * Formats a stat value for chart axis labels (compact, unit implied by title).
 * @param {string} metric
 * @param {number} value
 * @returns {number}
 */
export function formatStatsAxisValue(metric, value) {
  const number = Number(value) || 0;
  const axisValue = metric === 'airtime' || metric === 'towTime' ? number / 60 : number;
  const rounded = Math.round(axisValue * 10) / 10;
  return Object.is(rounded, -0) ? 0 : rounded;
}


export function aggregateScopedFlights(data, flights) {
  const aggregation = aggregateFlightsStats(flights);
  const years = [];
  const seenYears = {};
  flights.forEach(flight => {
    if (!seenYears[flight.year]) {
      seenYears[flight.year] = true;
      years.push(flight.year);
    }
  });
  years.sort((a, b) => a - b);

  return {
    years,
    sites: data && data.sites ? data.sites : [],
    gliders: data && data.gliders ? data.gliders : [],
    totals: aggregation.totals,
    buckets: aggregation.buckets,
    flights
  };
}


/**
 * Filters normalized stats flights and re-aggregates them for a scope.
 * @param {object} data - result of chartService.getStatsData()
 * @param {object} scope - { siteSeriesId, year, month }
 * @returns {object}
 */
export function buildScopedStatsData(data, scope = {}) {
  if (!data) {
    return null;
  }

  const hasSite = scope.siteSeriesId !== null && scope.siteSeriesId !== undefined &&
    scope.siteSeriesId !== '';
  const year = scope.year !== null && scope.year !== undefined ? Number(scope.year) : null;
  const month = scope.month !== null && scope.month !== undefined ? Number(scope.month) : null;

  const flights = (data.flights || []).filter(flight => {
    if (hasSite && flight.siteSeriesId !== String(scope.siteSeriesId)) {
      return false;
    }
    if (year !== null && flight.year !== year) {
      return false;
    }
    if (month !== null && flight.month !== month) {
      return false;
    }
    return true;
  });

  return aggregateScopedFlights(data, flights);
}


/**
 * Builds the shared filtered dataset used by all panes for a render.
 * @param {object} baseData
 * @param {object} state - { filters }
 * @param {Date} [now]
 * @returns {object}
 */
export function createStatsChartContext(baseData, state = {}, now = new Date()) {
  const filters = state.filters || {};
  const filteredFlights = filterStatsFlights(baseData ? baseData.flights : [], filters, now);
  const filteredData = aggregateScopedFlights(baseData, filteredFlights);

  let dateRange = resolveStatsDateFilter(filters.formattedDate, now);
  if (dateRange) {
    const today = dateToNum(now);
    let minFlightDate = null;
    let maxFlightDate = null;
    filteredFlights.forEach(flight => {
      if (minFlightDate === null || flight.dateNum < minFlightDate) {
        minFlightDate = flight.dateNum;
      }
      if (maxFlightDate === null || flight.dateNum > maxFlightDate) {
        maxFlightDate = flight.dateNum;
      }
    });
    let from = dateRange.from !== null && dateRange.from !== undefined ? dateRange.from : null;
    let to = dateRange.to !== null && dateRange.to !== undefined ? dateRange.to : null;
    if (from === null) {
      from = minFlightDate !== null ? minFlightDate : today;
    }
    if (to === null) {
      to = maxFlightDate !== null ? maxFlightDate : today;
    }
    if (from !== null && to !== null && from > to) {
      const swap = from;
      from = to;
      to = swap;
    }
    dateRange = { from, to };
  }

  return {
    baseData,
    filteredData,
    filters,
    dateRange,
    dateFilterIsShortcut: Boolean(
      filters.formattedDate && isDateShortcutValue(filters.formattedDate)
    ),
    selectedSiteNames: getSelectFilterValues(filters.siteName) || []
  };
}


export function getTimeCategories(data, state = {}) {
  if (state.dateRange && state.dateRange.from && state.dateRange.to) {
    const months = getMonthsInDateRange(state.dateRange);

    if (!state.dateFilterIsShortcut && months.length === 1) {
      const { year, month } = months[0];
      const daysInMonth = Util.getDaysInMonth(year, month);
      const categories = [];
      const keys = [];
      const ranges = [];
      for (let day = 1; day <= daysInMonth; day += 1) {
        const dateNum = year * 10000 + month * 100 + day;
        categories.push(day);
        keys.push(String(dateNum));
        ranges.push({ from: dateNum, to: dateNum });
      }
      return { bucketType: 'day', categories, keys, ranges, canSelect: true };
    }

    const categories = [];
    const keys = [];
    const ranges = [];
    months.forEach(({ year, month }) => {
      categories.push(`${Util.shortMonthNames[month - 1]} ${year}`);
      keys.push(`${year}-${pad2(month)}`);
      ranges.push(getMonthDateRange(year, month));
    });
    return { bucketType: 'month', categories, keys, ranges, canSelect: true };
  }

  const categories = (data && data.years ? data.years : []).slice()
    .sort((a, b) => a - b);
  return {
    bucketType: 'year',
    categories,
    keys: categories.map(year => String(year)),
    ranges: categories.map(year => getYearDateRange(year)),
    canSelect: true
  };
}


export function getGroupedCategories(groupBy) {
  if (groupBy === 'hour') {
    return {
      bucketType: 'hour',
      categories: HOUR_LABELS,
      keys: HOUR_LABELS.map(hour => String(hour)),
      canSelect: false
    };
  }
  if (groupBy === 'weekday') {
    return {
      bucketType: 'weekday',
      categories: WEEKDAY_LABELS.slice(),
      keys: WEEKDAY_LABELS.map((label, index) => String(index)),
      canSelect: false
    };
  }
  return null;
}


function buildPiePaneData(pane, context) {
  const data = (context.baseData && context.baseData.sites ? context.baseData.sites : [])
    .map(site => {
      const value = readValue(
        context.filteredData.totals.bySite[site.id],
        pane.metric,
        pane.aggregation
      );
      return {
        siteId: site.rawId !== null && site.rawId !== undefined ? site.rawId : null,
        name: site.name,
        color: site.color,
        y: value,
        sliced: context.selectedSiteNames.indexOf(site.name) !== -1
      };
    })
    .filter(slice => slice.y > 0);

  return { chartData: [ { data } ] };
}


function getPaneSeries(pane, context) {
  if (pane.seriesBy === 'site') {
    return (context.baseData.sites || []).map(site => ({
      id: site.id,
      name: site.name,
      color: site.color
    }));
  }
  if (pane.seriesBy === 'glider') {
    return (context.baseData.gliders || []).map(glider => ({
      id: glider.id,
      name: glider.name,
      color: glider.color
    }));
  }
  return [ { id: 'total', name: pane.title, color: chartService.getColor(0) } ];
}


const OVERLAY_COLORS = {
  sum: '#0AB2FF',
  avg: '#41A669',
  max: '#FFA509',
  min: '#AC67FA'
};

function buildOverlaySeries(pane, context, categoryInfo, overlays) {
  if (!categoryInfo || !Array.isArray(overlays) || !overlays.length) {
    return [];
  }
  const allowed = getApplicableStatsAggregations(pane.metric);
  const bucketMap = context.filteredData.buckets[categoryInfo.bucketType] || {};

  return overlays
    .filter(aggregation => allowed.indexOf(aggregation) !== -1)
    .map(aggregation => ({
      aggregation,
      label: getStatsAggregationLabel(aggregation),
      color: OVERLAY_COLORS[aggregation] || chartService.getColor(0),
      data: categoryInfo.keys.map(key => {
        const cell = bucketMap[key];
        const stats = cell ? cell.all : null;
        const value = getAggregatedValue(stats, pane.metric, aggregation);
        if (value === null || value === undefined || isNaN(value)) {
          return aggregation === 'sum' ? 0 : null;
        }
        return value;
      })
    }));
}


function buildSeriesPaneData(pane, context, categoryInfo, overlays) {
  const data = context.filteredData;
  const bucketMap = data.buckets[categoryInfo.bucketType] || {};
  const series = getPaneSeries(pane, context);

  const chartData = series.map(seriesItem => {
    const values = categoryInfo.keys.map(key => {
      const cell = bucketMap[key];
      const stats = getSeriesStats(cell, pane.seriesBy, seriesItem.id);
      return readValue(stats, pane.metric, pane.aggregation);
    });
    const totalStats = getSeriesStats(data.totals, pane.seriesBy, seriesItem.id);
    return {
      id: seriesItem.id,
      name: seriesItem.name,
      color: seriesItem.color,
      selected: pane.seriesBy === 'site' &&
        context.selectedSiteNames.indexOf(seriesItem.name) !== -1,
      data: values,
      sortCount: getAggregatedValue(totalStats, 'flightCount', 'sum')
    };
  });

  return {
    categories: categoryInfo.categories,
    chartData,
    canSelect: categoryInfo.canSelect,
    categoryRanges: buildCategoryRanges(categoryInfo),
    overlaySeries: buildOverlaySeries(pane, context, categoryInfo, overlays)
  };
}


function buildBubblePaneData(pane, context, categoryInfo, overlays) {
  const siteById = {};
  (context.baseData.sites || []).forEach(site => {
    siteById[site.id] = site;
  });

  const keyToIndex = {};
  categoryInfo.keys.forEach((key, index) => {
    keyToIndex[key] = index;
  });

  const bucketHeight = Altitude.getAltitudeInPilotUnits(ALTITUDE_BUCKET_METERS) ||
    ALTITUDE_BUCKET_METERS;
  const bucketPoints = {};

  (context.filteredData.flights || []).forEach(flight => {
    const categoryKey = getBucketKey(flight, categoryInfo.bucketType);
    const categoryIndex = keyToIndex[categoryKey];
    if (categoryIndex === undefined) {
      return;
    }
    const maxAltitude = flight.metrics.maxAltitude;
    if (maxAltitude === null || maxAltitude === undefined) {
      return;
    }

    const site = siteById[flight.siteSeriesId] || {
      id: flight.siteSeriesId,
      name: flight.siteName || 'Unknown site',
      color: chartService.getColor(0),
      launchAltitude: 0
    };
    const siteLaunch = Number(site.launchAltitude) || 0;
    const bucketNumber = (maxAltitude - siteLaunch) / bucketHeight;
    const from = (maxAltitude < siteLaunch || bucketNumber < 1)
      ? 0
      : Math.floor(bucketNumber) * bucketHeight + siteLaunch;
    const to = (maxAltitude < siteLaunch)
      ? siteLaunch + bucketHeight
      : Math.ceil(bucketNumber) * bucketHeight + siteLaunch;
    const mid = to - bucketHeight / 2;
    const bucketKey = `${flight.siteSeriesId}|${from}|${categoryIndex}`;

    if (!bucketPoints[bucketKey]) {
      bucketPoints[bucketKey] = {
        x: categoryIndex,
        y: mid,
        z: 0,
        name: site.name,
        color: site.color,
        from,
        to,
        flightIds: []
      };
    }
    bucketPoints[bucketKey].z += 1;
    bucketPoints[bucketKey].flightIds.push(flight.id);
  });

  const points = Object.values(bucketPoints).sort((a, b) => (a.x - b.x) || (a.y - b.y));

  return {
    categories: categoryInfo.categories,
    chartData: [ { data: points } ],
    altitudeUnit: Altitude.getUserAltitudeUnitShort(),
    overlaySeries: buildOverlaySeries(pane, context, categoryInfo, overlays)
  };
}


/**
 * Builds the applicable summary statistics for a pane over the current
 * filtered data (independent of the chart's selected aggregation).
 * @param {object} pane - catalog pane definition
 * @param {object} context - result of createStatsChartContext()
 * @returns {Array<{aggregation: string, label: string, value: number|null, formatted: string}>}
 */
export function getPaneSummaryStats(pane, context) {
  if (!pane || !context || !context.filteredData) {
    return [];
  }
  const totals = context.filteredData.totals && context.filteredData.totals.all;
  return getApplicableStatsAggregations(pane.metric).map(aggregation => {
    const value = getAggregatedValue(totals, pane.metric, aggregation);
    return {
      aggregation,
      label: getStatsAggregationLabel(aggregation),
      value,
      formatted: formatStatsValue(pane.metric, value)
    };
  });
}


/**
 * Builds ECharts props for a catalog pane from the shared chart context.
 * @param {object} pane - catalog pane definition
 * @param {object} context - result of createStatsChartContext()
 * @returns {object}
 */
export function buildStatsPaneData(pane, context, overlays = []) {
  if (!pane || !context || !context.baseData) {
    return { chartData: [], categories: [], overlaySeries: [] };
  }

  if (pane.chartType === 'pie') {
    return buildPiePaneData(pane, context);
  }

  const categoryData = context.filteredData || context.baseData;
  const categoryState = {
    dateRange: context.dateRange,
    dateFilterIsShortcut: context.dateFilterIsShortcut
  };

  if (pane.chartType === 'bubble') {
    const categoryInfo = getTimeCategories(categoryData, categoryState);
    return buildBubblePaneData(pane, context, categoryInfo, overlays);
  }

  const categoryInfo = pane.groupBy
    ? getGroupedCategories(pane.groupBy)
    : getTimeCategories(categoryData, categoryState);

  return buildSeriesPaneData(pane, context, categoryInfo, overlays);
}
