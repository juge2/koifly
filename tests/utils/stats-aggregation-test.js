/* eslint-disable no-unused-expressions */
import { expect } from 'chai';
import {
  NO_GLIDER_SERIES_ID,
  NO_SITE_SERIES_ID,
  addMetricValue,
  aggregateFlightsStats,
  createStatsAccumulator,
  getAggregatedValue,
  getApplicableStatsAggregations,
  getBucketKey,
  getGliderSeriesId,
  getStatsAggregationLabel,
  getStatsAggregationOptions,
  resolveStatsAggregation,
  getSeriesStats,
  getSiteSeriesId
} from '../../src/utils/stats-aggregation';


const flight = (overrides = {}) => Object.assign({
  id: 1,
  year: 2026,
  month: 1,
  day: 2,
  dateNum: 20260102,
  weekday: 5,
  hour: 14,
  siteId: 10,
  siteSeriesId: '10',
  gliderId: 5,
  gliderSeriesId: '5',
  metrics: {
    flightCount: 1,
    airtime: 60,
    maxAltitude: 1000,
    altitudeAboveLaunch: 400,
    altitudeGain: 300,
    xcDistance: 12,
    thermalGainAvg: 200,
    thermalGainMax: 350,
    towClimb: 150,
    towTime: 5,
    circleCount: 3,
    thermalEventCount: 2
  }
}, overrides);


describe('stats aggregation', () => {
  it('derives series ids for values and empty slots', () => {
    expect(getSiteSeriesId(10)).to.equal('10');
    expect(getSiteSeriesId(null)).to.equal(NO_SITE_SERIES_ID);
    expect(getSiteSeriesId(undefined)).to.equal(NO_SITE_SERIES_ID);
    expect(getGliderSeriesId(5)).to.equal('5');
    expect(getGliderSeriesId('')).to.equal(NO_GLIDER_SERIES_ID);
  });

  it('summarizes values into sum, max, min and count, skipping missing numbers', () => {
    const stats = createStatsAccumulator();

    addMetricValue(stats, 'airtime', 60);
    addMetricValue(stats, 'airtime', 30);
    addMetricValue(stats, 'airtime', null);
    addMetricValue(stats, 'airtime', undefined);
    addMetricValue(stats, 'airtime', 'bad');
    addMetricValue(stats, 'airtime', NaN);

    expect(stats.airtime).to.deep.equal({ sum: 90, max: 60, min: 30, count: 2 });
    expect(stats.maxAltitude).to.deep.equal({ sum: 0, max: null, min: null, count: 0 });
  });

  it('builds bucket keys for all supported bucket types', () => {
    const current = flight({ hour: 0 });

    expect(getBucketKey(current, 'year')).to.equal('2026');
    expect(getBucketKey(current, 'month')).to.equal('2026-01');
    expect(getBucketKey(current, 'day')).to.equal('20260102');
    expect(getBucketKey(current, 'hour')).to.equal('0');
    expect(getBucketKey(current, 'weekday')).to.equal('5');
    expect(getBucketKey(flight({ hour: null }), 'hour')).to.equal(null);
    expect(getBucketKey(current, 'unknown')).to.equal(null);
  });

  it('aggregates totals and per-bucket cells for all three series dimensions', () => {
    const first = flight({
      id: 1,
      year: 2025,
      month: 12,
      day: 31,
      dateNum: 20251231,
      weekday: 3,
      hour: 9
    });
    const second = flight({
      id: 2,
      metrics: {
        flightCount: 1,
        airtime: 30,
        maxAltitude: 1500,
        altitudeAboveLaunch: 900,
        altitudeGain: 500,
        xcDistance: 20,
        thermalGainAvg: null,
        thermalGainMax: null,
        towClimb: null,
        towTime: null,
        circleCount: 4,
        thermalEventCount: null
      }
    });
    const third = flight({
      id: 3,
      hour: null,
      siteId: null,
      siteSeriesId: NO_SITE_SERIES_ID,
      gliderId: null,
      gliderSeriesId: NO_GLIDER_SERIES_ID,
      metrics: {
        flightCount: 1,
        airtime: null,
        maxAltitude: 500,
        altitudeAboveLaunch: 100,
        altitudeGain: null,
        xcDistance: null,
        thermalGainAvg: null,
        thermalGainMax: null,
        towClimb: null,
        towTime: null,
        circleCount: null,
        thermalEventCount: null
      }
    });

    const { totals, buckets } = aggregateFlightsStats([first, second, third]);

    expect(getAggregatedValue(totals.all, 'flightCount', 'sum')).to.equal(3);
    expect(getAggregatedValue(totals.all, 'airtime', 'sum')).to.equal(90);
    expect(getAggregatedValue(totals.all, 'airtime', 'avg')).to.equal(45);
    expect(getAggregatedValue(totals.all, 'xcDistance', 'sum')).to.equal(32);
    expect(getAggregatedValue(totals.all, 'xcDistance', 'max')).to.equal(20);
    expect(getAggregatedValue(totals.all, 'maxAltitude', 'max')).to.equal(1500);

    const site10 = totals.bySite['10'];
    expect(getAggregatedValue(site10, 'flightCount', 'sum')).to.equal(2);
    expect(getAggregatedValue(site10, 'maxAltitude', 'max')).to.equal(1500);
    expect(getAggregatedValue(totals.bySite[NO_SITE_SERIES_ID], 'flightCount', 'sum')).to.equal(1);
    expect(getAggregatedValue(totals.byGlider['5'], 'airtime', 'sum')).to.equal(90);
    expect(getAggregatedValue(totals.byGlider[NO_GLIDER_SERIES_ID], 'flightCount', 'sum')).to.equal(1);

    expect(buckets.year['2025'].all.airtime.sum).to.equal(60);
    expect(buckets.year['2026'].all.airtime.sum).to.equal(30);
    expect(buckets.month['2026-01'].all.flightCount.sum).to.equal(2);
    expect(buckets.day['20260102'].all.flightCount.sum).to.equal(2);
    expect(buckets.hour['9'].all.flightCount.sum).to.equal(1);
    expect(buckets.hour['14'].all.flightCount.sum).to.equal(1);
    expect(buckets.hour['0']).to.not.be.ok;
    expect(buckets.weekday['5'].all.flightCount.sum).to.equal(2);
    expect(buckets.weekday['3'].all.flightCount.sum).to.equal(1);

    expect(getSeriesStats(buckets.year['2026'], 'site', '10').airtime.sum).to.equal(30);
    expect(getSeriesStats(buckets.year['2026'], 'glider', '5').flightCount.sum).to.equal(1);
    expect(getSeriesStats(buckets.year['2026'], 'none').flightCount.sum).to.equal(2);
    expect(getSeriesStats(buckets.year['2026'], 'site', 'missing')).to.equal(null);
    expect(getSeriesStats(null, 'site', '10')).to.equal(null);
  });

  it('exposes applicable aggregations and labels per metric', () => {
    expect(getApplicableStatsAggregations('flightCount')).to.deep.equal([ 'sum' ]);
    expect(getApplicableStatsAggregations('airtime'))
      .to.deep.equal(['sum', 'avg', 'max', 'min']);
    expect(getApplicableStatsAggregations('maxAltitude'))
      .to.deep.equal(['avg', 'max', 'min']);
    expect(getStatsAggregationLabel('sum')).to.equal('Total');
    expect(getStatsAggregationLabel('avg')).to.equal('Average');
    expect(getStatsAggregationOptions('maxAltitude')).to.deep.equal([
      { value: 'avg', label: 'Average' },
      { value: 'max', label: 'Max' },
      { value: 'min', label: 'Min' }
    ]);
    expect(resolveStatsAggregation('maxAltitude', 'max', 'sum')).to.equal('max');
    expect(resolveStatsAggregation('airtime', 'sum', 'avg')).to.equal('avg');
    expect(resolveStatsAggregation('flightCount', 'sum', 'avg')).to.equal('sum');
  });

  it('returns zero/null aggregate values for empty cells', () => {
    const stats = createStatsAccumulator();

    expect(getAggregatedValue(null, 'airtime', 'sum')).to.equal(0);
    expect(getAggregatedValue(stats, 'airtime', 'sum')).to.equal(0);
    expect(getAggregatedValue(stats, 'airtime', 'max')).to.equal(null);
    expect(getAggregatedValue(stats, 'airtime', 'avg')).to.equal(null);
    expect(getAggregatedValue(stats, 'unknown', 'sum')).to.equal(0);
  });
});
