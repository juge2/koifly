// Every pane that can be added to the stats dashboard. `metric` names the
// flight list field the pane aggregates (or `flightCount` for counting rows);
// `aggregation`, `chartType`, `seriesBy` and `groupBy` describe how to plot it.
export const STATS_PANE_CATALOG = [
  {
    id: 'flightsBySite',
    title: 'Total number of flights',
    metric: 'flightCount',
    aggregation: 'sum',
    chartType: 'pie',
    seriesBy: 'site',
    defaultSize: { w: 6, h: 4 }
  },
  {
    id: 'airtimeBySite',
    title: 'Total airtime',
    metric: 'airtime',
    aggregation: 'sum',
    chartType: 'pie',
    seriesBy: 'site',
    defaultSize: { w: 6, h: 4 }
  },
  {
    id: 'flightCountByTime',
    title: 'Number of flights',
    metric: 'flightCount',
    aggregation: 'sum',
    chartType: 'bar',
    seriesBy: 'site',
    timeSeries: true,
    defaultSize: { w: 6, h: 4 }
  },
  {
    id: 'airtimeByTime',
    title: 'Airtime',
    metric: 'airtime',
    aggregation: 'sum',
    chartType: 'bar',
    seriesBy: 'site',
    timeSeries: true,
    defaultSize: { w: 6, h: 4 }
  },
  {
    id: 'maxAltitudeByTime',
    title: 'Max altitude',
    metric: 'maxAltitude',
    aggregation: 'max',
    chartType: 'bubble',
    seriesBy: 'site',
    timeSeries: true,
    defaultSize: { w: 12, h: 4 }
  },
  {
    id: 'xcDistanceByTime',
    title: 'XC distance',
    metric: 'xcDistance',
    aggregation: 'sum',
    chartType: 'bar',
    seriesBy: 'site',
    timeSeries: true,
    defaultSize: { w: 6, h: 4 }
  },
  {
    id: 'altitudeAboveLaunchByTime',
    title: 'Altitude above launch',
    metric: 'altitudeAboveLaunch',
    aggregation: 'max',
    chartType: 'bar',
    seriesBy: 'site',
    timeSeries: true,
    defaultSize: { w: 6, h: 4 }
  },
  {
    id: 'altitudeGainByTime',
    title: 'Altitude gain',
    metric: 'altitudeGain',
    aggregation: 'sum',
    chartType: 'bar',
    seriesBy: 'site',
    timeSeries: true,
    defaultSize: { w: 6, h: 4 }
  },
  {
    id: 'thermalGainAvgByTime',
    title: 'Average thermal gain',
    metric: 'thermalGainAvg',
    aggregation: 'avg',
    chartType: 'bar',
    seriesBy: 'site',
    timeSeries: true,
    defaultSize: { w: 6, h: 4 }
  },
  {
    id: 'thermalGainMaxByTime',
    title: 'Max thermal gain',
    metric: 'thermalGainMax',
    aggregation: 'max',
    chartType: 'bar',
    seriesBy: 'site',
    timeSeries: true,
    defaultSize: { w: 6, h: 4 }
  },
  {
    id: 'towClimbByTime',
    title: 'Tow climb',
    metric: 'towClimb',
    aggregation: 'max',
    chartType: 'bar',
    seriesBy: 'site',
    timeSeries: true,
    defaultSize: { w: 6, h: 4 }
  },
  {
    id: 'towTimeByTime',
    title: 'Tow time',
    metric: 'towTime',
    aggregation: 'sum',
    chartType: 'bar',
    seriesBy: 'site',
    timeSeries: true,
    defaultSize: { w: 6, h: 4 }
  },
  {
    id: 'circlesByTime',
    title: 'Circles',
    metric: 'circleCount',
    aggregation: 'sum',
    chartType: 'bar',
    seriesBy: 'site',
    timeSeries: true,
    defaultSize: { w: 6, h: 4 }
  },
  {
    id: 'thermalEventsByTime',
    title: 'Thermals',
    metric: 'thermalEventCount',
    aggregation: 'sum',
    chartType: 'bar',
    seriesBy: 'site',
    timeSeries: true,
    defaultSize: { w: 6, h: 4 }
  },
  {
    id: 'flightsByGlider',
    title: 'Flights by glider',
    metric: 'flightCount',
    aggregation: 'sum',
    chartType: 'bar',
    seriesBy: 'glider',
    defaultSize: { w: 6, h: 4 }
  },
  {
    id: 'airtimeByGlider',
    title: 'Airtime by glider',
    metric: 'airtime',
    aggregation: 'sum',
    chartType: 'bar',
    seriesBy: 'glider',
    defaultSize: { w: 6, h: 4 }
  },
  {
    id: 'flightsByHour',
    title: 'Flights by hour of day',
    metric: 'flightCount',
    aggregation: 'sum',
    chartType: 'bar',
    seriesBy: 'none',
    groupBy: 'hour',
    defaultSize: { w: 6, h: 4 }
  },
  {
    id: 'flightsByWeekday',
    title: 'Flights by weekday',
    metric: 'flightCount',
    aggregation: 'sum',
    chartType: 'bar',
    seriesBy: 'none',
    groupBy: 'weekday',
    defaultSize: { w: 6, h: 4 }
  }
];


const DEFAULT_PANE_LAYOUT = [
  { i: 'flightsBySite', x: 0, y: 0, w: 6, h: 4 },
  { i: 'airtimeBySite', x: 6, y: 0, w: 6, h: 4 },
  { i: 'flightCountByTime', x: 0, y: 4, w: 6, h: 4 },
  { i: 'airtimeByTime', x: 6, y: 4, w: 6, h: 4 },
  { i: 'xcDistanceByTime', x: 0, y: 8, w: 6, h: 4 },
  { i: 'altitudeAboveLaunchByTime', x: 6, y: 8, w: 6, h: 4 },
  { i: 'maxAltitudeByTime', x: 0, y: 12, w: 12, h: 4 },
  { i: 'flightsByGlider', x: 0, y: 16, w: 6, h: 4 }
];


export function createDefaultStatsLayout() {
  return DEFAULT_PANE_LAYOUT.map(item => Object.assign({}, item));
}


export function getStatsPane(paneId, catalog = STATS_PANE_CATALOG) {
  return catalog.find(pane => pane.id === paneId) || null;
}


/**
 * Returns catalog panes that are not currently in the layout, in catalog order.
 * @param {Array} layout
 * @param {Array} [catalog]
 * @returns {Array}
 */
export function getAvailableStatsPanes(layout, catalog = STATS_PANE_CATALOG) {
  const shown = {};
  (layout || []).forEach(item => {
    shown[item.i] = true;
  });
  return catalog.filter(pane => !shown[pane.id]);
}
