import { expect } from 'chai';
import dataService from '../../src/services/data-service';
import FlightModel from '../../src/models/flight';
import uiStateService from '../../src/services/ui-state-service';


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


describe('FlightModel.getSharedListOutput', () => {
  const originalPilot = dataService.store.pilot;

  beforeEach(() => {
    dataService.store.pilot = {
      altitudeUnit: 'meters',
      distanceUnit: 'kilometers'
    };
  });

  afterEach(() => {
    dataService.store.pilot = originalPilot;
  });

  it('formats shared flight summaries with site, glider and pilot details', () => {
    const output = FlightModel.getSharedListOutput([ {
      id: 10,
      pilotId: 2,
      pilotName: 'Bob',
      siteId: 3,
      siteName: 'Alpha',
      site: {
        id: 3,
        name: 'Alpha',
        launchAltitude: 500,
        visibility: 'private'
      },
      gliderName: 'Wing',
      date: '2026-01-02',
      time: '10:30:00',
      maxAltitude: 1500,
      minAltitude: 900,
      airtime: 60,
      xcDistance: 10,
      visibility: 'groups',
      groupIds: [ 5 ],
      tags: [ 'xc' ]
    } ]);

    expect(output).to.have.lengthOf(1);
    expect(output[0]).to.include({
      id: 10,
      pilotName: 'Bob',
      siteName: 'Alpha',
      gliderName: 'Wing',
      altitude: 1500,
      altitudeAboveLaunch: 1000,
      visibility: 'groups'
    });
    expect(output[0].groupIds).to.deep.equal([ 5 ]);
    expect(output[0].date).to.equal('2026-01-02');
    expect(output[0].time).to.equal('10:30');
  });

  it('builds shared flight detail data for opening a shared row', () => {
    const item = FlightModel.getSharedItemOutput({
      id: 10,
      pilotId: 2,
      pilotName: 'Bob',
      siteId: 3,
      siteName: 'Alpha',
      site: { id: 3, name: 'Alpha', launchAltitude: 500, visibility: 'private' },
      gliderName: 'Wing',
      date: '2026-01-02',
      time: '10:30:00',
      maxAltitude: 1500,
      airtime: 60,
      remarks: 'Nice flight',
      tags: [ 'xc' ],
      visibility: 'groups',
      groupIds: [ 5 ],
      igc: 'igc content'
    });

    expect(item).to.include({
      id: 10,
      siteName: 'Alpha',
      gliderName: 'Wing',
      visibility: 'groups',
      igc: 'igc content'
    });
    expect(item.site).to.include({ id: 3, name: 'Alpha' });
    expect(item.groupIds).to.deep.equal([ 5 ]);
  });
});


describe('FlightModel.getNewItemOutput visibility default', () => {
  let originalStore;

  beforeEach(() => {
    originalStore = dataService.store;
    dataService.store = {
      pilot: { id: 1, altitudeUnit: 'meters', distanceUnit: 'kilometers' },
      flights: {},
      sites: {},
      gliders: {},
      gliderInspections: {}
    };
    uiStateService.reset();
  });

  afterEach(() => {
    uiStateService.reset();
    dataService.store = originalStore;
  });

  it('uses the last remembered visibility and groups for a new flight', () => {
    FlightModel.rememberVisibility('groups');
    FlightModel.rememberGroupIds([6, 5, 5, 'bad']);

    const output = FlightModel.getNewItemOutput();

    expect(output.visibility).to.equal('groups');
    expect(output.groupIds).to.deep.equal([6, 5]);
  });

  it('falls back to me-only when no valid visibility was stored', () => {
    uiStateService.setSetting('flightDefaultVisibility', 'invalid');

    const output = FlightModel.getNewItemOutput();

    expect(output.visibility).to.equal('me');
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

  it('sends visibility and valid group ids', () => {
    const data = FlightModel.getDataForServer(newFlight({
      visibility: 'groups',
      groupIds: ['5', 7, 'bad']
    }));

    expect(data.visibility).to.equal('groups');
    expect(data.groupIds).to.deep.equal([5, 7]);
  });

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
