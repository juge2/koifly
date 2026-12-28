export const STATS_METRICS = [
  'flightCount',
  'airtime',
  'maxAltitude',
  'altitudeAboveLaunch',
  'altitudeGain',
  'xcDistance',
  'thermalGainAvg',
  'thermalGainMax',
  'towClimb',
  'towTime',
  'circleCount',
  'thermalEventCount'
];

export const STATS_BUCKET_TYPES = ['year', 'month', 'day', 'hour', 'weekday'];

export const STATS_AGGREGATION_LABELS = {
  sum: 'Total',
  avg: 'Average',
  max: 'Max',
  min: 'Min'
};

// Aggregations that make sense for each metric. For example, totalling
// altitudes is not meaningful, while averaging/counting durations is.
export const APPLICABLE_STATS_AGGREGATIONS = {
  flightCount: [ 'sum' ],
  airtime: ['sum', 'avg', 'max', 'min'],
  maxAltitude: ['avg', 'max', 'min'],
  altitudeAboveLaunch: ['avg', 'max', 'min'],
  altitudeGain: ['sum', 'avg', 'max', 'min'],
  xcDistance: ['sum', 'avg', 'max', 'min'],
  thermalGainAvg: ['avg', 'max', 'min'],
  thermalGainMax: ['avg', 'max', 'min'],
  towClimb: ['avg', 'max', 'min'],
  towTime: ['sum', 'avg', 'max', 'min'],
  circleCount: ['sum', 'avg', 'max', 'min'],
  thermalEventCount: ['sum', 'avg', 'max', 'min']
};

export const NO_SITE_SERIES_ID = 'no-site';
export const NO_GLIDER_SERIES_ID = 'no-glider';


const pad2 = value => (value < 10 ? `0${value}` : String(value));

export function getSiteSeriesId(siteId) {
  if (siteId === null || siteId === undefined || siteId === '') {
    return NO_SITE_SERIES_ID;
  }
  return String(siteId);
}

export function getGliderSeriesId(gliderId) {
  if (gliderId === null || gliderId === undefined || gliderId === '') {
    return NO_GLIDER_SERIES_ID;
  }
  return String(gliderId);
}


export function getApplicableStatsAggregations(metric) {
  return (APPLICABLE_STATS_AGGREGATIONS[metric] || ['sum', 'avg', 'max', 'min']).slice();
}


export function getStatsAggregationLabel(aggregation) {
  return STATS_AGGREGATION_LABELS[aggregation] || aggregation;
}


export function getStatsAggregationOptions(metric) {
  return getApplicableStatsAggregations(metric).map(aggregation => ({
    value: aggregation,
    label: getStatsAggregationLabel(aggregation)
  }));
}


/**
 * Chooses the pane aggregation, preferring an applicable override and then
 * the catalog default.
 * @param {string} metric
 * @param {string} defaultAggregation
 * @param {string} [override]
 * @returns {string}
 */
export function resolveStatsAggregation(metric, defaultAggregation, override) {
  const options = getApplicableStatsAggregations(metric);
  if (override && options.indexOf(override) !== -1) {
    return override;
  }
  if (defaultAggregation && options.indexOf(defaultAggregation) !== -1) {
    return defaultAggregation;
  }
  return options[0];
}


export function createMetricStat() {
  return { sum: 0, max: null, min: null, count: 0 };
}


export function createStatsAccumulator() {
  const stats = {};
  STATS_METRICS.forEach(metric => {
    stats[metric] = createMetricStat();
  });
  return stats;
}


export function addMetricValue(stats, metric, value) {
  if (!stats || !stats[metric]) {
    return;
  }
  if (typeof value !== 'number' || isNaN(value)) {
    return;
  }

  const stat = stats[metric];
  stat.sum += value;
  stat.count += 1;
  if (stat.max === null || value > stat.max) {
    stat.max = value;
  }
  if (stat.min === null || value < stat.min) {
    stat.min = value;
  }
}


export function addFlightMetrics(stats, metrics) {
  if (!stats || !metrics) {
    return;
  }
  STATS_METRICS.forEach(metric => {
    addMetricValue(stats, metric, metrics[metric]);
  });
}


export function createStatsCell() {
  return {
    all: createStatsAccumulator(),
    bySite: {},
    byGlider: {}
  };
}


function addFlightToCell(cell, flight) {
  addFlightMetrics(cell.all, flight.metrics);

  const siteId = flight.siteSeriesId || getSiteSeriesId(flight.siteId);
  if (!cell.bySite[siteId]) {
    cell.bySite[siteId] = createStatsAccumulator();
  }
  addFlightMetrics(cell.bySite[siteId], flight.metrics);

  const gliderId = flight.gliderSeriesId || getGliderSeriesId(flight.gliderId);
  if (!cell.byGlider[gliderId]) {
    cell.byGlider[gliderId] = createStatsAccumulator();
  }
  addFlightMetrics(cell.byGlider[gliderId], flight.metrics);
}


/**
 * Returns the bucket key a normalized flight belongs to for the given bucket
 * type, or null when the flight has no value for that dimension (e.g. no time
 * for the `hour` bucket).
 * @param {object} flight
 * @param {string} bucketType
 * @returns {string|null}
 */
export function getBucketKey(flight, bucketType) {
  switch (bucketType) {
    case 'year':
      return flight.year !== null && flight.year !== undefined ? String(flight.year) : null;
    case 'month':
      return (flight.year !== null && flight.year !== undefined &&
        flight.month !== null && flight.month !== undefined)
        ? `${flight.year}-${pad2(flight.month)}`
        : null;
    case 'day':
      return flight.dateNum !== null && flight.dateNum !== undefined
        ? String(flight.dateNum)
        : null;
    case 'hour':
      return flight.hour !== null && flight.hour !== undefined
        ? String(flight.hour)
        : null;
    case 'weekday':
      return flight.weekday !== null && flight.weekday !== undefined
        ? String(flight.weekday)
        : null;
    default:
      return null;
  }
}


function addToBucketMap(bucketMap, key, flight) {
  if (key === null) {
    return;
  }
  if (!bucketMap[key]) {
    bucketMap[key] = createStatsCell();
  }
  addFlightToCell(bucketMap[key], flight);
}


/**
 * Aggregates normalized stats flights into totals and per-bucket cells.
 * Every cell has `all`, `bySite` and `byGlider` accumulators.
 * @param {Array} flights
 * @returns {{totals: object, buckets: object}}
 */
export function aggregateFlightsStats(flights) {
  const buckets = {};
  STATS_BUCKET_TYPES.forEach(bucketType => {
    buckets[bucketType] = {};
  });

  const totals = createStatsCell();

  (flights || []).forEach(flight => {
    addFlightToCell(totals, flight);
    STATS_BUCKET_TYPES.forEach(bucketType => {
      addToBucketMap(buckets[bucketType], getBucketKey(flight, bucketType), flight);
    });
  });

  return { totals, buckets };
}


/**
 * Reads an aggregate value from a metric stat accumulator.
 * @param {object|null} stats
 * @param {string} metric
 * @param {string} [aggregation] - sum | max | min | avg
 * @returns {number|null}
 */
export function getAggregatedValue(stats, metric, aggregation = 'sum') {
  const stat = stats && stats[metric];
  if (!stat || !stat.count) {
    return aggregation === 'sum' ? 0 : null;
  }

  switch (aggregation) {
    case 'max':
      return stat.max;
    case 'min':
      return stat.min;
    case 'avg':
      return stat.sum / stat.count;
    case 'sum':
    default:
      return stat.sum;
  }
}


/**
 * Picks the accumulator for a series from a stats cell.
 * @param {object|null} cell
 * @param {string} seriesBy - site | glider | none
 * @param {string} [seriesId]
 * @returns {object|null}
 */
export function getSeriesStats(cell, seriesBy, seriesId) {
  if (!cell) {
    return null;
  }
  if (seriesBy === 'site') {
    return cell.bySite[seriesId] || null;
  }
  if (seriesBy === 'glider') {
    return cell.byGlider[seriesId] || null;
  }
  return cell.all;
}
