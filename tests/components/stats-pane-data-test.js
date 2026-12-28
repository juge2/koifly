/* eslint-disable no-unused-expressions */
import { expect } from 'chai';
import dataService from '../../src/services/data-service';
import {
  buildScopedStatsData,
  buildStatsPaneData,
  createStatsChartContext,
  formatStatsAxisValue,
  formatStatsValue,
  getGroupedCategories,
  getPaneSummaryStats,
  getTimeCategories
} from '../../src/components/stats-views/stats-pane-data';
import { aggregateFlightsStats } from '../../src/utils/stats-aggregation';


const DEFAULT_METRICS = {
  flightCount: 1,
  airtime: 60,
  maxAltitude: 1000,
  altitudeAboveLaunch: 500,
  altitudeGain: 300,
  xcDistance: 10,
  thermalGainAvg: 100,
  thermalGainMax: 200,
  towClimb: 150,
  towTime: 30,
  circleCount: 2,
  thermalEventCount: 1
};

let nextFlightId = 1;

const makeFlight = (overrides = {}) => {
  const year = overrides.year || 2026;
  const month = overrides.month || 1;
  const day = overrides.day || 10;
  const siteId = overrides.siteId !== undefined ? overrides.siteId : 10;
  const gliderId = overrides.gliderId !== undefined ? overrides.gliderId : 5;
  const siteSeriesId = siteId === null ? 'no-site' : String(siteId);
  const gliderSeriesId = gliderId === null ? 'no-glider' : String(gliderId);
  const id = overrides.id !== undefined ? overrides.id : nextFlightId++;
  let siteName = null;
  if (siteId === 10) {
    siteName = 'Alpha';
  } else if (siteId !== null) {
    siteName = 'Beta';
  }
  const flight = Object.assign({
    id,
    date: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    dateNum: year * 10000 + month * 100 + day,
    year,
    month,
    day,
    weekday: 5,
    hour: 10,
    siteId,
    siteName,
    siteSeriesId,
    gliderId,
    gliderName: gliderId === null ? null : 'Wing',
    gliderSeriesId,
    pilotId: 100,
    pilotName: 'Pilot'
  }, overrides);
  flight.metrics = Object.assign({}, DEFAULT_METRICS, overrides.metrics || {});
  return flight;
};

const SITES = [
  { id: '10', rawId: 10, name: 'Alpha', color: '#f00', launchAltitude: 500 },
  { id: '11', rawId: 11, name: 'Beta', color: '#0f0', launchAltitude: 600 },
  { id: 'no-site', rawId: null, name: 'No site', color: '#999', launchAltitude: 0 }
];
const GLIDERS = [
  { id: '5', rawId: 5, name: 'Wing', color: '#00f' },
  { id: 'no-glider', rawId: null, name: 'No glider', color: '#999' }
];

const makeData = (flights, sites = SITES, gliders = GLIDERS) => {
  const aggregation = aggregateFlightsStats(flights);
  const years = Array.from(new Set(flights.map(flight => flight.year))).sort((a, b) => a - b);
  return {
    years,
    sites,
    gliders,
    totals: aggregation.totals,
    buckets: aggregation.buckets,
    flights
  };
};

const PIE_PANE = {
  id: 'airtimeBySite',
  title: 'Total airtime',
  metric: 'airtime',
  aggregation: 'sum',
  chartType: 'pie',
  seriesBy: 'site'
};
const TIME_PANE = {
  id: 'flightCountByTime',
  title: 'Number of flights',
  metric: 'flightCount',
  aggregation: 'sum',
  chartType: 'bar',
  seriesBy: 'site',
  timeSeries: true
};
const AIRTIME_TIME_PANE = {
  id: 'airtimeByTime',
  title: 'Airtime',
  metric: 'airtime',
  aggregation: 'sum',
  chartType: 'bar',
  seriesBy: 'site',
  timeSeries: true
};
const GLIDER_PANE = {
  id: 'flightsByGlider',
  title: 'Flights by glider',
  metric: 'flightCount',
  aggregation: 'sum',
  chartType: 'bar',
  seriesBy: 'glider'
};
const BUBBLE_PANE = {
  id: 'maxAltitudeByTime',
  title: 'Max altitude',
  metric: 'maxAltitude',
  aggregation: 'max',
  chartType: 'bubble',
  seriesBy: 'site',
  timeSeries: true
};


describe('stats pane data formatting', () => {
  let originalStore;

  beforeEach(() => {
    originalStore = dataService.store;
    dataService.store = {
      pilot: { altitudeUnit: 'meters', distanceUnit: 'kilometers' }
    };
  });

  afterEach(() => {
    dataService.store = originalStore;
  });

  it('formats metric values for tooltips and labels', () => {
    expect(formatStatsValue('airtime', 90)).to.equal('1 h 30 min');
    expect(formatStatsValue('towTime', 90)).to.equal('1 min 30 s');
    expect(formatStatsValue('maxAltitude', 1000)).to.equal('1000 m');
    expect(formatStatsValue('maxAltitude', 1000.55)).to.equal('1000.6 m');
    expect(formatStatsValue('altitudeAboveLaunch', -50)).to.equal('-50 m');
    expect(formatStatsValue('xcDistance', 12.34)).to.equal('12.3 km');
    expect(formatStatsValue('flightCount', 3)).to.equal('3');
    expect(formatStatsValue('flightCount', 3.4)).to.equal('3.4');
    expect(formatStatsValue('circleCount', 2.25)).to.equal('2.3');
    expect(formatStatsValue('airtime', null)).to.equal('–');
  });

  it('formats axis values compactly', () => {
    expect(formatStatsAxisValue('airtime', 90)).to.equal(1.5);
    expect(formatStatsAxisValue('towTime', 120)).to.equal(2);
    expect(formatStatsAxisValue('flightCount', 3.6)).to.equal(3.6);
    expect(formatStatsAxisValue('maxAltitude', 1000.4)).to.equal(1000.4);
  });
});


describe('stats pane categories and scopes', () => {
  it('builds year, month and day categories from the date range filter', () => {
    const baseData = makeData([
      makeFlight({ year: 2025 }),
      makeFlight({ year: 2026 }),
      makeFlight({ year: 2026, day: 12 })
    ]);

    const years = getTimeCategories(baseData, {});
    expect(years).to.deep.equal({
      bucketType: 'year',
      categories: [2025, 2026],
      keys: ['2025', '2026'],
      ranges: [
        { from: 20250101, to: 20251231 },
        { from: 20260101, to: 20261231 }
      ],
      canSelect: true
    });

    const shortcutMonths = getTimeCategories(baseData, {
      dateRange: { from: 20260101, to: 20261003 },
      dateFilterIsShortcut: true
    });
    expect(shortcutMonths.bucketType).to.equal('month');
    expect(shortcutMonths.categories).to.have.lengthOf(10);
    expect(shortcutMonths.categories[0]).to.equal('Jan 2026');
    expect(shortcutMonths.categories[9]).to.equal('Oct 2026');
    expect(shortcutMonths.keys[0]).to.equal('2026-01');
    expect(shortcutMonths.ranges[0]).to.deep.equal({ from: 20260101, to: 20260131 });
    expect(shortcutMonths.ranges[9]).to.deep.equal({ from: 20261001, to: 20261031 });

    // Shortcuts stay monthly even when the range is inside a single month.
    const janShortcut = getTimeCategories(baseData, {
      dateRange: { from: 20260101, to: 20260120 },
      dateFilterIsShortcut: true
    });
    expect(janShortcut.bucketType).to.equal('month');
    expect(janShortcut.categories).to.deep.equal([ 'Jan 2026' ]);

    // A custom range inside one calendar month switches to day buckets.
    const days = getTimeCategories(baseData, {
      dateRange: { from: 20260201, to: 20260228 },
      dateFilterIsShortcut: false
    });
    expect(days.bucketType).to.equal('day');
    expect(days.categories).to.have.lengthOf(28);
    expect(days.categories[0]).to.equal(1);
    expect(days.categories[27]).to.equal(28);
    expect(days.keys[0]).to.equal('20260201');
    expect(days.keys[27]).to.equal('20260228');
    expect(days.ranges[0]).to.deep.equal({ from: 20260201, to: 20260201 });
    expect(days.ranges[27]).to.deep.equal({ from: 20260228, to: 20260228 });
    expect(days.canSelect).to.equal(true);

    const leapDays = getTimeCategories(baseData, {
      dateRange: { from: 20240201, to: 20240229 },
      dateFilterIsShortcut: false
    });
    expect(leapDays.categories).to.have.lengthOf(29);
  });

  it('uses month buckets across a multi-month custom range', () => {
    const baseData = makeData([
      makeFlight({ year: 2026, month: 2 }),
      makeFlight({ year: 2026, month: 4 })
    ]);

    const categories = getTimeCategories(baseData, {
      dateRange: { from: 20260115, to: 20260403 },
      dateFilterIsShortcut: false
    });
    expect(categories.bucketType).to.equal('month');
    expect(categories.categories).to.deep.equal([
      'Jan 2026', 'Feb 2026', 'Mar 2026', 'Apr 2026'
    ]);
    expect(categories.keys).to.deep.equal(['2026-01', '2026-02', '2026-03', '2026-04']);
    expect(categories.canSelect).to.equal(true);
  });

  it('applies the global filter bar values to every chart scope', () => {
    const data = makeData([
      makeFlight({ id: 1, year: 2026, month: 2, siteId: 10, gliderId: 5, metrics: { airtime: 60 } }),
      makeFlight({ id: 2, year: 2026, month: 3, siteId: 11, gliderId: 5, metrics: { airtime: 30 } }),
      makeFlight({ id: 3, year: 2026, month: 3, siteId: 10, gliderId: 5, metrics: { airtime: 45 } }),
      makeFlight({ id: 4, year: 2025, month: 3, siteId: 10, gliderId: 5, metrics: { airtime: 20 } })
    ]);
    data.flights[0].pilotName = 'Pilot';
    data.flights[1].pilotName = 'Buddy';
    data.flights[2].pilotName = 'Pilot';
    data.flights[3].pilotName = 'Pilot';
    data.flights[0].gliderName = 'Wing';
    data.flights[1].gliderName = 'Wing';
    data.flights[2].gliderName = 'Wing';
    data.flights[3].gliderName = 'Wing';
    data.flights[0].siteName = 'Alpha';
    data.flights[1].siteName = 'Beta';
    data.flights[2].siteName = 'Alpha';
    data.flights[3].siteName = 'Alpha';

    const now = new Date(2026, 11, 27);
    const context = createStatsChartContext(data, {
      filters: {
        siteName: [ 'Alpha' ],
        pilotName: [ 'Pilot' ],
        gliderName: [ 'Wing' ],
        formattedDate: { shortcut: 'thisYearSoFar' }
      }
    }, now);

    expect(context.filteredData.flights.map(flight => flight.id)).to.deep.equal([1, 3]);
    expect(context.filteredData.totals.all.airtime.sum).to.equal(105);
    expect(context.dateRange).to.deep.equal({ from: 20260101, to: 20261227 });
    expect(context.dateFilterIsShortcut).to.equal(true);
    expect(context.selectedSiteNames).to.deep.equal([ 'Alpha' ]);

    const series = buildStatsPaneData(TIME_PANE, context);
    expect(series.categories).to.deep.equal([
      'Jan 2026', 'Feb 2026', 'Mar 2026', 'Apr 2026', 'May 2026', 'Jun 2026',
      'Jul 2026', 'Aug 2026', 'Sep 2026', 'Oct 2026', 'Nov 2026', 'Dec 2026'
    ]);
    expect(series.chartData.find(item => item.id === '10').data[1]).to.equal(1);
    expect(series.chartData.find(item => item.id === '10').data[2]).to.equal(1);
    expect(series.chartData.find(item => item.id === '11').data[2]).to.equal(0);
    expect(series.categoryRanges['Mar 2026']).to.deep.equal({ from: 20260301, to: 20260331 });
  });

  it('expands open-ended date filters using the matching flight dates', () => {
    const data = makeData([
      makeFlight({ id: 1, year: 2025, month: 5, day: 1 }),
      makeFlight({ id: 2, year: 2026, month: 6, day: 1 })
    ]);
    const now = new Date(2026, 11, 27);

    const fromOnly = createStatsChartContext(data, {
      filters: { formattedDate: { from: '20260101', to: '' } }
    }, now);
    expect(fromOnly.filteredData.flights.map(flight => flight.id)).to.deep.equal([ 2 ]);
    expect(fromOnly.dateRange).to.deep.equal({ from: 20260101, to: 20260601 });

    const toOnly = createStatsChartContext(data, {
      filters: { formattedDate: { from: '', to: '20251231' } }
    }, now);
    expect(toOnly.filteredData.flights.map(flight => flight.id)).to.deep.equal([ 1 ]);
    expect(toOnly.dateRange).to.deep.equal({ from: 20250501, to: 20251231 });
  });

  it('builds fixed hour and weekday categories', () => {
    const hours = getGroupedCategories('hour');
    expect(hours.bucketType).to.equal('hour');
    expect(hours.categories).to.have.lengthOf(24);
    expect(hours.keys[23]).to.equal('23');
    expect(hours.canSelect).to.equal(false);

    const weekdays = getGroupedCategories('weekday');
    expect(weekdays.categories).to.deep.equal([
      'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'
    ]);
    expect(weekdays.keys[6]).to.equal('6');
    expect(getGroupedCategories('unknown')).to.equal(null);
  });

  it('re-aggregates flights for a site/year/month scope without mutating source data', () => {
    const flights = [
      makeFlight({ id: 1, year: 2025, siteId: 10, metrics: { airtime: 60 } }),
      makeFlight({ id: 2, year: 2026, month: 1, siteId: 10, metrics: { airtime: 30 } }),
      makeFlight({ id: 3, year: 2026, month: 2, siteId: 11, metrics: { airtime: 45 } }),
      makeFlight({ id: 4, year: 2026, month: 1, siteId: null, metrics: { airtime: 15 } })
    ];
    const data = makeData(flights);

    const scoped = buildScopedStatsData(data, { siteSeriesId: '10', year: 2026, month: 1 });
    expect(scoped.flights.map(flight => flight.id)).to.deep.equal([ 2 ]);
    expect(scoped.years).to.deep.equal([ 2026 ]);
    expect(scoped.totals.all.airtime.sum).to.equal(30);
    expect(scoped.totals.bySite['10'].flightCount.sum).to.equal(1);
    expect(scoped.totals.bySite['11']).to.equal(undefined);
    expect(scoped.sites).to.equal(data.sites);
    expect(data.flights).to.have.lengthOf(4);

    const noSite = buildScopedStatsData(data, { siteSeriesId: 'no-site' });
    expect(noSite.flights.map(flight => flight.id)).to.deep.equal([ 4 ]);
    expect(buildScopedStatsData(null, {})).to.equal(null);
  });
});


describe('stats pane data builders', () => {
  let originalStore;

  beforeEach(() => {
    originalStore = dataService.store;
    dataService.store = {
      pilot: { altitudeUnit: 'meters', distanceUnit: 'kilometers' }
    };
  });

  afterEach(() => {
    dataService.store = originalStore;
  });

  it('builds current-range summary stats that apply to the metric', () => {
    const data = makeData([
      makeFlight({
        id: 1, year: 2025, siteId: 10, metrics: { airtime: 60, maxAltitude: 800 }
      }),
      makeFlight({
        id: 2, year: 2026, siteId: 10, metrics: { airtime: 60, maxAltitude: 1000 }
      }),
      makeFlight({
        id: 3, year: 2026, siteId: 10, metrics: { airtime: 120, maxAltitude: 1400 }
      })
    ]);
    const context = createStatsChartContext(data, {
      filters: { formattedDate: { from: '20260101', to: '20261231' } }
    });

    expect(getPaneSummaryStats({
      metric: 'airtime'
    }, context)).to.deep.equal([
      { aggregation: 'sum', label: 'Total', value: 180, formatted: '3 h 0 min' },
      { aggregation: 'avg', label: 'Average', value: 90, formatted: '1 h 30 min' },
      { aggregation: 'max', label: 'Max', value: 120, formatted: '2 h 0 min' },
      { aggregation: 'min', label: 'Min', value: 60, formatted: '1 h 0 min' }
    ]);

    expect(getPaneSummaryStats({
      metric: 'maxAltitude'
    }, context).map(stat => stat.label)).to.deep.equal(['Average', 'Max', 'Min']);
    expect(getPaneSummaryStats({
      metric: 'maxAltitude'
    }, context)[1]).to.deep.equal({
      aggregation: 'max',
      label: 'Max',
      value: 1400,
      formatted: '1400 m'
    });

    expect(getPaneSummaryStats({
      metric: 'flightCount'
    }, context)).to.deep.equal([
      { aggregation: 'sum', label: 'Total', value: 2, formatted: '2' }
    ]);
  });

  it('returns empty summary stats without a stats context', () => {
    expect(getPaneSummaryStats({ metric: 'airtime' }, null)).to.deep.equal([]);
    expect(getPaneSummaryStats(null, createStatsChartContext(makeData([]), {}))).to.deep.equal([]);
  });

  it('builds pie slices from the filtered totals and highlights filtered sites', () => {
    const data = makeData([
      makeFlight({ id: 1, year: 2025, siteId: 10, metrics: { airtime: 60 } }),
      makeFlight({ id: 2, year: 2026, siteId: 11, metrics: { airtime: 30 } }),
      makeFlight({ id: 3, year: 2026, siteId: 10, metrics: { airtime: 40 } })
    ]);

    const allTime = buildStatsPaneData(PIE_PANE, createStatsChartContext(data, {}));
    expect(allTime.chartData[0].data).to.deep.equal([
      { siteId: 10, name: 'Alpha', color: '#f00', y: 100, sliced: false },
      { siteId: 11, name: 'Beta', color: '#0f0', y: 30, sliced: false }
    ]);

    const siteFiltered = buildStatsPaneData(PIE_PANE, createStatsChartContext(data, {
      filters: { siteName: [ 'Alpha' ] }
    }));
    expect(siteFiltered.chartData[0].data).to.deep.equal([
      { siteId: 10, name: 'Alpha', color: '#f00', y: 100, sliced: true }
    ]);

    const thisYear = buildStatsPaneData(PIE_PANE, createStatsChartContext(data, {
      filters: { formattedDate: { from: '20260101', to: '20261231' } }
    }));
    expect(thisYear.chartData[0].data).to.deep.equal([
      { siteId: 10, name: 'Alpha', color: '#f00', y: 40, sliced: false },
      { siteId: 11, name: 'Beta', color: '#0f0', y: 30, sliced: false }
    ]);
  });

  it('builds stacked time-series bars per site for years, months and days', () => {
    const data = makeData([
      makeFlight({ id: 1, year: 2025, siteId: 10 }),
      makeFlight({ id: 2, year: 2026, month: 2, day: 3, siteId: 10 }),
      makeFlight({ id: 3, year: 2026, month: 2, day: 4, siteId: 11 })
    ]);

    const years = buildStatsPaneData(TIME_PANE, createStatsChartContext(data, {}));
    expect(years.categories).to.deep.equal([2025, 2026]);
    expect(years.canSelect).to.equal(true);
    expect(years.categoryRanges[2026]).to.deep.equal({ from: 20260101, to: 20261231 });
    expect(years.chartData.map(series => series.id)).to.deep.equal(['10', '11', 'no-site']);
    expect(years.chartData.slice(0, 2)).to.deep.equal([
      {
        id: '10',
        name: 'Alpha',
        color: '#f00',
        selected: false,
        data: [1, 1],
        sortCount: 2
      },
      {
        id: '11',
        name: 'Beta',
        color: '#0f0',
        selected: false,
        data: [0, 1],
        sortCount: 1
      }
    ]);
    expect(years.chartData[2].data).to.deep.equal([0, 0]);
    expect(years.chartData[2].sortCount).to.equal(0);

    const months = buildStatsPaneData(TIME_PANE, createStatsChartContext(data, {
      filters: { formattedDate: { from: '20260101', to: '20261231' } }
    }));
    expect(months.categories).to.have.lengthOf(12);
    expect(months.categories[0]).to.equal('Jan 2026');
    expect(months.categories[11]).to.equal('Dec 2026');
    expect(months.canSelect).to.equal(true);
    expect(months.chartData[0].data[1]).to.equal(1);
    expect(months.chartData[0].data[0]).to.equal(0);
    expect(months.categoryRanges['Feb 2026']).to.deep.equal({ from: 20260201, to: 20260228 });

    const days = buildStatsPaneData(TIME_PANE, createStatsChartContext(data, {
      filters: { formattedDate: { from: '20260201', to: '20260228' } }
    }));
    expect(days.categories).to.have.lengthOf(28);
    expect(days.canSelect).to.equal(true);
    expect(days.chartData[0].data[2]).to.equal(1);
    expect(days.chartData[1].data[3]).to.equal(1);
    expect(days.categoryRanges[3]).to.deep.equal({ from: 20260203, to: 20260203 });
  });

  it('applies the site filter to site and glider panes', () => {
    const data = makeData([
      makeFlight({ id: 1, year: 2026, siteId: 10, gliderId: 5 }),
      makeFlight({ id: 2, year: 2026, siteId: 11, gliderId: 5 })
    ]);
    const context = createStatsChartContext(data, {
      filters: { siteName: [ 'Alpha' ] }
    });

    const bySite = buildStatsPaneData(TIME_PANE, context);
    const alpha = bySite.chartData.find(series => series.id === '10');
    const beta = bySite.chartData.find(series => series.id === '11');
    expect(alpha).to.deep.equal({
      id: '10',
      name: 'Alpha',
      color: '#f00',
      selected: true,
      data: [ 1 ],
      sortCount: 1
    });
    expect(beta.selected).to.equal(false);
    expect(beta.data).to.deep.equal([ 0 ]);
    expect(beta.sortCount).to.equal(0);

    const byGlider = buildStatsPaneData(GLIDER_PANE, context);
    expect(byGlider.categories).to.deep.equal([ 2026 ]);
    const wing = byGlider.chartData.find(series => series.id === '5');
    expect(wing.data).to.deep.equal([ 1 ]);
    expect(wing.sortCount).to.equal(1);
  });

  it('builds overlay time-series lines for toggled summary aggregations', () => {
    const data = makeData([
      makeFlight({
        id: 1, year: 2025, siteId: 10, metrics: { airtime: 60, maxAltitude: 1000 }
      }),
      makeFlight({
        id: 2, year: 2026, siteId: 10, metrics: { airtime: 60, maxAltitude: 1200 }
      }),
      makeFlight({
        id: 3, year: 2026, siteId: 11, metrics: { airtime: 120, maxAltitude: null }
      })
    ]);
    const context = createStatsChartContext(data, {});
    const result = buildStatsPaneData(AIRTIME_TIME_PANE, context, ['sum', 'avg', 'max', 'min']);

    expect(result.categories).to.deep.equal([2025, 2026]);
    expect(result.overlaySeries.map(line => line.aggregation))
      .to.deep.equal(['sum', 'avg', 'max', 'min']);
    expect(result.overlaySeries.map(line => line.label))
      .to.deep.equal(['Total', 'Average', 'Max', 'Min']);
    expect(result.overlaySeries[0].data).to.deep.equal([60, 180]);
    expect(result.overlaySeries[1].data).to.deep.equal([60, 90]);
    expect(result.overlaySeries[2].data).to.deep.equal([60, 120]);
    expect(result.overlaySeries[3].data).to.deep.equal([60, 60]);
    result.overlaySeries.forEach(line => {
      expect(line.color).to.be.a('string');
    });

    const filtered = buildStatsPaneData(AIRTIME_TIME_PANE, context, ['avg', 'unknown']);
    expect(filtered.overlaySeries.map(line => line.aggregation)).to.deep.equal([ 'avg' ]);

    const bubble = buildStatsPaneData(BUBBLE_PANE, context, ['avg', 'max', 'sum']);
    expect(bubble.overlaySeries.map(line => line.aggregation)).to.deep.equal(['avg', 'max']);
    expect(bubble.overlaySeries[1].data).to.deep.equal([1000, 1200]);
  });

  it('leaves null gaps in non-additive overlay lines for empty buckets', () => {
    const data = makeData([
      makeFlight({
        id: 1, year: 2025, siteId: 10, metrics: { airtime: 60, maxAltitude: 1000 }
      }),
      makeFlight({
        id: 2, year: 2026, siteId: 10, metrics: { airtime: 60, maxAltitude: null }
      })
    ]);
    const context = createStatsChartContext(data, {});
    const result = buildStatsPaneData(BUBBLE_PANE, context, ['avg', 'max']);
    expect(result.overlaySeries[0].data).to.deep.equal([1000, null]);
    expect(result.overlaySeries[1].data).to.deep.equal([1000, null]);
  });

  it('supports average and max aggregations when reading buckets', () => {
    const data = makeData([
      makeFlight({
        id: 1,
        year: 2026,
        siteId: 10,
        metrics: { thermalGainAvg: 100, altitudeAboveLaunch: 400 }
      }),
      makeFlight({
        id: 2,
        year: 2026,
        siteId: 10,
        metrics: { thermalGainAvg: 300, altitudeAboveLaunch: 900 }
      })
    ]);

    const avgPane = {
      id: 'thermalGainAvgByTime',
      title: 'Average thermal gain',
      metric: 'thermalGainAvg',
      aggregation: 'avg',
      chartType: 'bar',
      seriesBy: 'site',
      timeSeries: true
    };
    const maxPane = {
      id: 'altitudeAboveLaunchByTime',
      title: 'Altitude above launch',
      metric: 'altitudeAboveLaunch',
      aggregation: 'max',
      chartType: 'bar',
      seriesBy: 'site',
      timeSeries: true
    };

    const context = createStatsChartContext(data, {});
    expect(buildStatsPaneData(avgPane, context).chartData[0].data).to.deep.equal([ 200 ]);
    expect(buildStatsPaneData(maxPane, context).chartData[0].data).to.deep.equal([ 900 ]);
  });

  it('builds hour-of-day and weekday distributions without click selection', () => {
    const weekdayFlights = [
      makeFlight({ id: 1, hour: 9, weekday: 1 }),
      makeFlight({ id: 2, hour: 14, weekday: 1 }),
      makeFlight({ id: 3, hour: 14, weekday: 3 }),
      makeFlight({ id: 4, hour: null, weekday: 5 })
    ];
    const data = makeData(weekdayFlights);
    const hourPane = {
      id: 'flightsByHour',
      title: 'Flights by hour of day',
      metric: 'flightCount',
      aggregation: 'sum',
      chartType: 'bar',
      seriesBy: 'none',
      groupBy: 'hour'
    };
    const weekdayPane = {
      id: 'flightsByWeekday',
      title: 'Flights by weekday',
      metric: 'flightCount',
      aggregation: 'sum',
      chartType: 'bar',
      seriesBy: 'none',
      groupBy: 'weekday'
    };
    const context = createStatsChartContext(data, {});

    const hours = buildStatsPaneData(hourPane, context);
    expect(hours.categories).to.have.lengthOf(24);
    expect(hours.canSelect).to.equal(false);
    expect(hours.categoryRanges).to.deep.equal({});
    expect(hours.chartData).to.have.lengthOf(1);
    expect(hours.chartData[0].data[9]).to.equal(1);
    expect(hours.chartData[0].data[14]).to.equal(2);
    expect(hours.chartData[0].data[10]).to.equal(0);

    const weekdays = buildStatsPaneData(weekdayPane, context);
    expect(weekdays.categories).to.have.lengthOf(7);
    expect(weekdays.chartData[0].data[1]).to.equal(2);
    expect(weekdays.chartData[0].data[3]).to.equal(1);
    expect(weekdays.chartData[0].data[5]).to.equal(1);
  });

  it('builds max-altitude bubble points by time category and site bucket', () => {
    const data = makeData([
      makeFlight({ id: 1, year: 2025, siteId: 10, metrics: { maxAltitude: 1050 } }),
      makeFlight({ id: 2, year: 2025, siteId: 10, metrics: { maxAltitude: 1080 } }),
      makeFlight({ id: 3, year: 2026, siteId: 11, metrics: { maxAltitude: 750 } }),
      makeFlight({ id: 4, year: 2026, siteId: 10, metrics: { maxAltitude: null } })
    ]);

    const years = buildStatsPaneData(BUBBLE_PANE, createStatsChartContext(data, {}));
    expect(years.categories).to.deep.equal([2025, 2026]);
    expect(years.altitudeUnit).to.equal('m');
    expect(years.chartData[0].data).to.deep.equal([
      {
        x: 0,
        y: 1000,
        z: 2,
        name: 'Alpha',
        color: '#f00',
        from: 900,
        to: 1100,
        flightIds: [1, 2]
      },
      {
        x: 1,
        y: 700,
        z: 1,
        name: 'Beta',
        color: '#0f0',
        from: 0,
        to: 800,
        flightIds: [ 3 ]
      }
    ]);

    const months = buildStatsPaneData(BUBBLE_PANE, createStatsChartContext(data, {
      filters: { formattedDate: { from: '20260101', to: '20261231' } }
    }));
    expect(months.categories).to.have.lengthOf(12);
    expect(months.chartData[0].data[0].x).to.equal(0);

    const siteFiltered = buildStatsPaneData(BUBBLE_PANE, createStatsChartContext(data, {
      filters: { siteName: [ 'Alpha' ] }
    }));
    expect(siteFiltered.chartData[0].data.every(point => point.name === 'Alpha'))
      .to.equal(true);
  });
});
