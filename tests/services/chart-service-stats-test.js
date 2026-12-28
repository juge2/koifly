/* eslint-disable no-unused-expressions */
import { expect } from 'chai';
import Sinon from 'sinon';
import Altitude from '../../src/utils/altitude';
import chartService from '../../src/services/chart-service';
import dataService from '../../src/services/data-service';
import Distance from '../../src/utils/distance';
import FlightModel from '../../src/models/flight';
import {
  NO_GLIDER_SERIES_ID,
  NO_SITE_SERIES_ID
} from '../../src/utils/stats-aggregation';


describe('chartService.getStatsData', () => {
  const buildFlights = () => ({
    1: {
      id: 1,
      siteId: 10,
      gliderId: 5,
      pilotId: 100,
      date: '2020-05-01',
      time: '09:30',
      airtime: 60,
      altitude: 1000,
      maxAltitude: null,
      altitudeGain: 100,
      xcDistance: 5000,
      towClimb: 200,
      towTime: 10,
      circleCount: 3,
      thermalEventCount: 2,
      thermalGainAvg: 150,
      thermalGainMax: 300
    },
    2: {
      id: 2,
      siteId: 10,
      gliderId: 5,
      pilotId: 100,
      date: '2021-06-02T12:00:00.000Z',
      time: '14:05:00',
      airtime: 30,
      altitude: 800,
      maxAltitude: 1400,
      altitudeGain: null,
      xcDistance: null,
      towClimb: null,
      towTime: null,
      circleCount: null,
      thermalEventCount: null,
      thermalGainAvg: null,
      thermalGainMax: null
    },
    3: {
      id: 3,
      siteId: 11,
      gliderId: 6,
      pilotId: 200,
      date: '2021-06-03',
      time: null,
      airtime: 45,
      altitude: 900,
      maxAltitude: null,
      altitudeGain: 50,
      xcDistance: 3000
    },
    4: {
      id: 4,
      siteId: null,
      gliderId: null,
      pilotId: null,
      date: '2022-07-04',
      time: '24:10',
      airtime: null,
      altitude: 700,
      maxAltitude: null
    }
  });

  const sites = {
    10: { id: 10, name: 'Alyaska', launchAltitude: 500 },
    11: { id: 11, name: 'El Tepual', launchAltitude: 600 }
  };
  const gliders = {
    5: { id: 5, name: 'Wing' },
    6: { id: 6, name: 'Discus' }
  };

  let originalStore;
  let originalRevision;
  let store;
  let flightsStub;

  const setup = ({ flights, altitudeUnit = 'meters', distanceUnit = 'kilometers' } = {}) => {
    store = {
      pilot: { altitudeUnit, distanceUnit },
      sites,
      gliders
    };
    dataService.store = store;
    flightsStub = Sinon.stub(FlightModel, 'getStoreContent').returns(flights || buildFlights());
  };

  beforeEach(() => {
    originalStore = dataService.store;
    originalRevision = dataService.storeRevision;
    dataService.storeRevision = 0;
    chartService._statsDataCache = null;
  });

  afterEach(() => {
    dataService.store = originalStore;
    dataService.storeRevision = originalRevision;
    chartService._statsDataCache = null;
    Sinon.restore();
  });

  it('normalizes flights into pilot units and aggregates totals and buckets', () => {
    setup();

    const data = chartService.getStatsData();

    expect(data.years).to.deep.equal([2020, 2021, 2022]);
    expect(data.flights).to.have.lengthOf(4);

    const first = data.flights.find(flight => flight.id === 1);
    expect(first.dateNum).to.equal(20200501);
    expect(first.weekday).to.equal(5);
    expect(first.hour).to.equal(9);
    expect(first.siteSeriesId).to.equal('10');
    expect(first.siteName).to.equal('Alyaska');
    expect(first.gliderSeriesId).to.equal('5');
    expect(first.gliderName).to.equal('Wing');
    expect(first.metrics.airtime).to.equal(60);
    expect(first.metrics.maxAltitude).to.equal(1000);
    expect(first.metrics.altitudeAboveLaunch).to.equal(500);
    expect(first.metrics.xcDistance).to.be.closeTo(5, 0.0001);

    const second = data.flights.find(flight => flight.id === 2);
    expect(second.date).to.equal('2021-06-02');
    expect(second.hour).to.equal(14);
    expect(second.metrics.maxAltitude).to.equal(1400);
    expect(second.metrics.altitudeAboveLaunch).to.equal(900);

    const fourth = data.flights.find(flight => flight.id === 4);
    expect(fourth.hour).to.equal(null);
    expect(fourth.siteSeriesId).to.equal(NO_SITE_SERIES_ID);
    expect(fourth.gliderSeriesId).to.equal(NO_GLIDER_SERIES_ID);

    expect(data.totals.all.flightCount.sum).to.equal(4);
    expect(data.totals.all.airtime.sum).to.equal(135);
    expect(data.totals.bySite['10'].flightCount.sum).to.equal(2);
    expect(data.totals.bySite['11'].airtime.sum).to.equal(45);
    expect(data.totals.bySite[NO_SITE_SERIES_ID].flightCount.sum).to.equal(1);
    expect(data.totals.byGlider['5'].airtime.sum).to.equal(90);
    expect(data.totals.byGlider[NO_GLIDER_SERIES_ID].flightCount.sum).to.equal(1);

    expect(data.buckets.year['2020'].all.flightCount.sum).to.equal(1);
    expect(data.buckets.year['2021'].all.flightCount.sum).to.equal(2);
    expect(data.buckets.month['2021-06'].all.flightCount.sum).to.equal(2);
    expect(data.buckets.day['20220604']).to.not.be.ok;
    expect(data.buckets.day['20220704'].all.flightCount.sum).to.equal(1);
    expect(data.buckets.hour['9'].all.flightCount.sum).to.equal(1);
    expect(data.buckets.hour['14'].all.airtime.sum).to.equal(30);
    expect(data.buckets.weekday['5'].all.flightCount.sum).to.equal(1);
    expect(data.buckets.weekday['3'].all.flightCount.sum).to.equal(1);

    expect(data.sites.map(site => site.id)).to.deep.equal(['10', '11', NO_SITE_SERIES_ID]);
    expect(data.sites[0].name).to.equal('Alyaska');
    expect(data.sites[0].color).to.equal(chartService.getColor(0));
    expect(data.sites.find(site => site.id === NO_SITE_SERIES_ID).name).to.equal('No site');
    expect(data.gliders.map(glider => glider.id)).to.deep.equal(['5', '6', NO_GLIDER_SERIES_ID]);
    expect(data.gliders.find(glider => glider.id === NO_GLIDER_SERIES_ID).name).to.equal('No glider');
  });

  it('converts altitude and distance metrics to the pilot units', () => {
    setup({ altitudeUnit: 'feet', distanceUnit: 'miles' });

    const data = chartService.getStatsData();
    const first = data.flights.find(flight => flight.id === 1);
    const expectedAltitude = Altitude.getAltitudeInPilotUnits(1000);
    const expectedLaunch = Altitude.getAltitudeInPilotUnits(500);

    expect(first.metrics.maxAltitude).to.equal(expectedAltitude);
    expect(first.metrics.altitudeAboveLaunch).to.equal(expectedAltitude - expectedLaunch);
    expect(first.metrics.altitudeGain).to.equal(Altitude.getAltitudeInPilotUnits(100));
    expect(first.metrics.thermalGainAvg).to.equal(Altitude.getAltitudeInPilotUnits(150));
    expect(first.metrics.thermalGainMax).to.equal(Altitude.getAltitudeInPilotUnits(300));
    expect(first.metrics.towClimb).to.equal(Altitude.getAltitudeInPilotUnits(200));
    expect(first.metrics.xcDistance).to.be.closeTo(
      Distance.getDistanceInPilotUnits(5000),
      0.00001
    );
  });

  it('ignores flights without altitude info for altitude metrics', () => {
    setup({
      flights: {
        1: {
          id: 1,
          siteId: 10,
          gliderId: 5,
          pilotId: 100,
          date: '2026-01-01',
          airtime: 10,
          altitude: 0,
          maxAltitude: null
        },
        2: {
          id: 2,
          siteId: 10,
          gliderId: 5,
          pilotId: 100,
          date: '2026-01-02',
          airtime: 20,
          altitude: 1500,
          maxAltitude: null
        },
        3: {
          id: 3,
          siteId: 10,
          gliderId: 5,
          pilotId: 100,
          date: '2026-01-03',
          airtime: 30,
          altitude: 300,
          maxAltitude: null
        }
      }
    });

    const data = chartService.getStatsData();
    const first = data.flights.find(flight => flight.id === 1);
    const second = data.flights.find(flight => flight.id === 2);

    const third = data.flights.find(flight => flight.id === 3);
    expect(first.metrics.maxAltitude).to.equal(null);
    expect(first.metrics.altitudeAboveLaunch).to.equal(null);
    expect(second.metrics.maxAltitude).to.equal(1500);
    expect(second.metrics.altitudeAboveLaunch).to.equal(1000);
    expect(third.metrics.maxAltitude).to.equal(300);
    expect(third.metrics.altitudeAboveLaunch).to.equal(null);
    expect(data.totals.all.maxAltitude.count).to.equal(2);
    expect(data.totals.all.altitudeAboveLaunch.count).to.equal(1);
    expect(data.totals.all.altitudeAboveLaunch.sum).to.equal(1000);
    expect(data.totals.all.altitudeAboveLaunch.min).to.equal(1000);
    expect(data.totals.all.altitudeAboveLaunch.max).to.equal(1000);
    expect(data.totals.all.flightCount.sum).to.equal(3);
  });

  it('filters by pilot, site, glider and date range', () => {
    setup();

    const byPilot = chartService.getStatsData({ pilotId: 100 });
    expect(byPilot.flights.map(flight => flight.id)).to.deep.equal([1, 2]);
    expect(byPilot.totals.all.airtime.sum).to.equal(90);

    const bySite = chartService.getStatsData({ siteId: 11 });
    expect(bySite.flights.map(flight => flight.id)).to.deep.equal([ 3 ]);

    const byGlider = chartService.getStatsData({ gliderId: 5 });
    expect(byGlider.flights.map(flight => flight.id)).to.deep.equal([1, 2]);

    const noSite = chartService.getStatsData({ siteId: NO_SITE_SERIES_ID });
    expect(noSite.flights.map(flight => flight.id)).to.deep.equal([ 4 ]);

    const noGlider = chartService.getStatsData({ gliderId: NO_GLIDER_SERIES_ID });
    expect(noGlider.flights.map(flight => flight.id)).to.deep.equal([ 4 ]);

    const range = chartService.getStatsData({
      fromDateNum: 20210602,
      toDateNum: 20220603
    });
    expect(range.flights.map(flight => flight.id)).to.deep.equal([2, 3]);
    expect(range.years).to.deep.equal([ 2021 ]);
  });

  it('caches results until options, source data or pilot units change', () => {
    setup();

    const firstCall = chartService.getStatsData();
    const secondCall = chartService.getStatsData();
    expect(secondCall).to.equal(firstCall);

    const filtered = chartService.getStatsData({ pilotId: 100 });
    expect(filtered).to.not.equal(firstCall);
    expect(filtered.flights).to.have.lengthOf(2);

    dataService.storeRevision = 1;
    const afterRevision = chartService.getStatsData();
    expect(afterRevision).to.not.equal(firstCall);

    dataService.store = Object.assign({}, dataService.store, {
      pilot: { altitudeUnit: 'feet', distanceUnit: 'miles' }
    });
    const afterUnitChange = chartService.getStatsData();
    expect(afterUnitChange).to.not.equal(afterRevision);
  });

  it('returns empty aggregates for an empty store', () => {
    setup({ flights: {} });

    const data = chartService.getStatsData();
    expect(data.years).to.deep.equal([]);
    expect(data.flights).to.deep.equal([]);
    expect(data.totals.all.flightCount.sum).to.equal(0);
    expect(data.buckets.year).to.deep.equal({});
    expect(data.sites).to.have.lengthOf(2);
    expect(data.gliders).to.have.lengthOf(2);
  });

  it('passes through store errors and unloaded store state', () => {
    flightsStub = Sinon.stub(FlightModel, 'getStoreContent');
    const error = { error: 'boom' };
    flightsStub.returns(error);
    expect(chartService.getStatsData()).to.equal(error);

    flightsStub.returns(null);
    expect(chartService.getStatsData()).to.equal(null);
  });
});
