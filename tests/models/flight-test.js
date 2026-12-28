import { expect } from 'chai';
import dataService from '../../src/services/data-service';
import FlightModel from '../../src/models/flight';


describe('FlightModel.getAltitudeAboveLaunch', () => {
  let originalStore;

  beforeEach(() => {
    originalStore = dataService.store;
    dataService.store = {
      pilot: { altitudeUnit: 'meters' },
      sites: {
        10: { id: 10, launchAltitude: 1000 }
      }
    };
  });

  afterEach(() => {
    dataService.store = originalStore;
  });

  it('subtracts site launch altitude from the flight altitude', () => {
    expect(FlightModel.getAltitudeAboveLaunch(10, 1500)).to.equal(500);
  });

  it('returns NaN when the flight is below the site launch altitude', () => {
    expect(Number.isNaN(FlightModel.getAltitudeAboveLaunch(10, 500))).to.equal(true);
  });

  it('returns NaN when no flight altitude information is available', () => {
    expect(Number.isNaN(FlightModel.getAltitudeAboveLaunch(10, 0))).to.equal(true);
    expect(Number.isNaN(FlightModel.getAltitudeAboveLaunch(10, null))).to.equal(true);
    expect(Number.isNaN(FlightModel.getAltitudeAboveLaunch(10, undefined))).to.equal(true);
    expect(Number.isNaN(FlightModel.getAltitudeAboveLaunch(10, ''))).to.equal(true);
  });
});


describe('FlightModel.getDataForServer', () => {
  const originalPilot = dataService.store.pilot;

  beforeEach(() => {
    dataService.store.pilot = { altitudeUnit: 'meters' };
  });

  afterEach(() => {
    dataService.store.pilot = originalPilot;
  });

  const newFlight = overrides => Object.assign({
    date: '2026-01-01',
    time: '',
    siteId: null,
    gliderId: null,
    altitude: '',
    altitudeUnit: 'meters',
    hours: '',
    minutes: '',
    remarks: '',
    tags: [],
    igc: null,
    igcFileName: null
  }, overrides);

  it('sends the no-site/no-glider zero placeholder as null', () => {
    const data = FlightModel.getDataForServer(newFlight({
      siteId: 0,
      gliderId: 0
    }));

    expect(data.siteId).to.equal(null);
    expect(data.gliderId).to.equal(null);
  });

  it('sends selected site and glider ids as numbers', () => {
    const data = FlightModel.getDataForServer(newFlight({
      siteId: '42',
      gliderId: '7'
    }));

    expect(data.siteId).to.equal(42);
    expect(data.gliderId).to.equal(7);
  });
});
