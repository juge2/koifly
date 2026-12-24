import { expect } from 'chai';
import dataService from '../../src/services/data-service';
import FlightModel from '../../src/models/flight';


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
