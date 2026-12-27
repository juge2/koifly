import Altitude from '../../utils/altitude';
import chartService from '../../services/chart-service';
import Distance from '../../utils/distance';
import Util from '../../utils/util';
import {
  aggregateFlightsStats,
  getAggregatedValue,
  getBucketKey,
  getSeriesStats
} from '../../utils/stats-aggregation';
import {
  dateToNum,
  filterStatsFlights,
  getMonthsInDateRange,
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

function getMonthNumber(selectedMonth) {
  if (!selectedMonth) {
    return null;
  }
  const index = Util.shortMonthNames.indexOf(selectedMonth);
  return index >= 0 ? index + 1 : null;
}

function readValue(stats, metric, aggregation) {
  const value = getAggregatedValue(stats, metric, aggregation);
  if (value === null || value === undefined || isNaN(value)) {
    return 0;
  }
  return value;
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
    case 'towClimb': {
      const formatted = Altitude.formatAltitudeShort(number);
      if (formatted && formatted !== '–') {
        return formatted;
      }
      return `${Math.round(number)} ${Altitude.getUserAltitudeUnitShort()}`;
    }
    case 'xcDistance': {
      const formatted = Distance.formatDistance(number);
      return formatted || `${number} ${Distance.getUserDistanceUnitShort()}`;
    }
    default:
      return String(Math.round(number));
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
  if (metric === 'airtime' || metric === 'towTime') {
    return Math.round(number / 60);
  }
  return Math.round(number);
}


/**
 * Filters normalized stats flights and re-aggregates them for a scope.
 * @param {object} data - result of chartService.getStatsData()
 * @param {object} scope - { siteSeriesId, year, month }
 * @returns {object}
 */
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
 * Builds the shared data scopes used by all panes for a render.
 * Global filter bar values are applied first, then time/site drill-down.
 * @param {object} baseData
 * @param {object} state - filters, selectedSiteId, selectedYear, selectedMonth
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

  const selectedYear = state.selectedYear !== null && state.selectedYear !== undefined
    ? Number(state.selectedYear)
    : null;
  const monthNumber = getMonthNumber(state.selectedMonth);
  const selectedSiteId = state.selectedSiteId !== null &&
    state.selectedSiteId !== undefined && state.selectedSiteId !== ''
    ? state.selectedSiteId
    : null;
  const siteSeriesId = selectedSiteId !== null ? String(selectedSiteId) : null;

  return {
    baseData,
    filteredData,
    filters,
    dateRange,
    selectedSiteId,
    siteSeriesId,
    selectedYear,
    selectedMonth: state.selectedMonth || null,
    selectedMonthNumber: monthNumber,
    timeData: buildScopedStatsData(filteredData, { year: selectedYear, month: monthNumber }),
    scopedData: buildScopedStatsData(filteredData, {
      siteSeriesId,
      year: selectedYear,
      month: monthNumber
    })
  };
}


/**
 * Parses a "Jan 2026" category label back into year and month info.
 * @param {*} label
 * @returns {{year: number, monthShort: string, monthNumber: number}|null}
 */
export function parseMonthYearLabel(label) {
  if (typeof label !== 'string') {
    return null;
  }
  const parts = label.split(' ');
  if (parts.length !== 2) {
    return null;
  }
  const monthIndex = Util.shortMonthNames.indexOf(parts[0]);
  const year = Number(parts[1]);
  if (monthIndex < 0 || !isFinite(year)) {
    return null;
  }
  return { year, monthShort: parts[0], monthNumber: monthIndex + 1 };
}


export function getTimeCategories(baseData, state = {}) {
  const selectedYear = state.selectedYear !== null && state.selectedYear !== undefined
    ? Number(state.selectedYear)
    : null;
  const monthNumber = getMonthNumber(state.selectedMonth);

  if (selectedYear && monthNumber) {
    const daysInMonth = Util.getDaysInMonth(selectedYear, monthNumber);
    const categories = [];
    const keys = [];
    for (let day = 1; day <= daysInMonth; day += 1) {
      categories.push(day);
      keys.push(String(selectedYear * 10000 + monthNumber * 100 + day));
    }
    return { bucketType: 'day', categories, keys, canSelect: false };
  }

  if (selectedYear) {
    const categories = Util.shortMonthNames.slice();
    const keys = categories.map((month, index) => `${selectedYear}-${pad2(index + 1)}`);
    return { bucketType: 'month', categories, keys, canSelect: true };
  }

  if (state.dateRange && state.dateRange.from && state.dateRange.to) {
    const months = getMonthsInDateRange(state.dateRange);
    const categories = months.map(({ year, month }) => `${Util.shortMonthNames[month - 1]} ${year}`);
    const keys = months.map(({ year, month }) => `${year}-${pad2(month)}`);
    return { bucketType: 'month', categories, keys, canSelect: true };
  }

  const categories = (baseData && baseData.years ? baseData.years : []).slice()
    .sort((a, b) => a - b);
  return {
    bucketType: 'year',
    categories,
    keys: categories.map(year => String(year)),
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


function buildPiePaneData(pane, timeData, context) {
  const data = (context.baseData && context.baseData.sites ? context.baseData.sites : [])
    .map(site => {
      const value = readValue(
        timeData.totals.bySite[site.id],
        pane.metric,
        pane.aggregation
      );
      return {
        siteId: site.rawId !== null && site.rawId !== undefined ? site.rawId : null,
        name: site.name,
        color: site.color,
        y: value,
        sliced: context.selectedSiteId !== null &&
          site.rawId !== null && site.rawId !== undefined &&
          String(site.rawId) === String(context.selectedSiteId)
      };
    })
    .filter(slice => slice.y > 0);

  return { chartData: [ { data } ] };
}


function getPaneSeries(pane, context) {
  if (pane.seriesBy === 'site') {
    let sites = context.baseData.sites || [];
    if (context.selectedSiteId !== null) {
      sites = sites.filter(site => (
        site.rawId !== null && site.rawId !== undefined &&
        String(site.rawId) === String(context.selectedSiteId)
      ));
    }
    return sites.map(site => ({ id: site.id, name: site.name, color: site.color }));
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


function buildSeriesPaneData(pane, context, categoryInfo) {
  const scopedData = context.scopedData;
  const bucketMap = scopedData.buckets[categoryInfo.bucketType] || {};
  const series = getPaneSeries(pane, context);

  const chartData = series.map(seriesItem => {
    const values = categoryInfo.keys.map(key => {
      const cell = bucketMap[key];
      const stats = getSeriesStats(cell, pane.seriesBy, seriesItem.id);
      return readValue(stats, pane.metric, pane.aggregation);
    });
    const totalStats = getSeriesStats(scopedData.totals, pane.seriesBy, seriesItem.id);
    return {
      id: seriesItem.id,
      name: seriesItem.name,
      color: seriesItem.color,
      selected: pane.seriesBy === 'site' && context.siteSeriesId !== null &&
        seriesItem.id === context.siteSeriesId,
      data: values,
      sortCount: getAggregatedValue(totalStats, 'flightCount', 'sum')
    };
  });

  return {
    categories: categoryInfo.categories,
    chartData,
    canSelect: categoryInfo.canSelect
  };
}


function buildBubblePaneData(pane, context, categoryInfo) {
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

  (context.scopedData.flights || []).forEach(flight => {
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
    altitudeUnit: Altitude.getUserAltitudeUnitShort()
  };
}


/**
 * Builds ECharts props for a catalog pane from the shared chart context.
 * @param {object} pane - catalog pane definition
 * @param {object} context - result of createStatsChartContext()
 * @returns {object}
 */
export function buildStatsPaneData(pane, context) {
  if (!pane || !context || !context.baseData) {
    return { chartData: [], categories: [] };
  }

  if (pane.chartType === 'pie') {
    return buildPiePaneData(pane, context.timeData, context);
  }

  const categoryData = context.filteredData || context.baseData;
  const categoryState = {
    selectedYear: context.selectedYear,
    selectedMonth: context.selectedMonth,
    dateRange: context.dateRange
  };

  if (pane.chartType === 'bubble') {
    const categoryInfo = getTimeCategories(categoryData, categoryState);
    return buildBubblePaneData(pane, context, categoryInfo);
  }

  const categoryInfo = pane.groupBy
    ? getGroupedCategories(pane.groupBy)
    : getTimeCategories(categoryData, categoryState);

  return buildSeriesPaneData(pane, context, categoryInfo);
}
