import { expect } from 'chai';
import Sinon from 'sinon';
import queryHandler from '../../src/server/handlers/query-handler';
import * as xcQueue from '../../src/server/helpers/xc-scoring-queue';
import * as terrainProfile from '../../src/server/helpers/terrain-profile';
import * as getAllDataModule from '../../src/server/helpers/get-all-data';
import Flight from '../../src/orm/models/flights';
import Pilot from '../../src/orm/models/pilots';
import Site from '../../src/orm/models/sites';


function saveRequest(data) {
  return {
    method: 'post',
    auth: { credentials: { userId: 1 } },
    payload: {
      pilotId: 1,
      dataType: 'flight',
      data,
      lastModified: null
    }
  };
}


function fullFlightData(overrides = {}) {
  return Object.assign({
    id: 5,
    date: '2026-01-01',
    time: null,
    siteId: 2,
    altitude: 1000,
    airtime: 60,
    gliderId: null,
    remarks: 'remarks',
    tags: [],
    igc: 'same-igc',
    igcFileName: 'flight.igc'
  }, overrides);
}


function existingFlight(overrides = {}) {
  const flight = Object.assign({
    id: 5,
    pilotId: 1,
    siteId: 2,
    igc: 'same-igc',
    xcResults: JSON.stringify([ { id: 'xcontest', score: 1 } ]),
    terrainProfile: {
      complete: true,
      spacingMeters: 50,
      targetSpacingMeters: 50
    }
  }, overrides);
  flight.update = Sinon.stub().resolves(flight);
  return flight;
}


describe('flight save XC scheduling', () => {
  let scheduleStub;
  let findAllDataStub;

  beforeEach(() => {
    Sinon.stub(Pilot, 'findByPk').resolves({
      id: 1,
      altitudeUnit: 'meters',
      excludeTowClimb: true
    });
    Sinon.stub(Site, 'findByPk').resolves({ launchType: 'foot' });
    Sinon.stub(terrainProfile, 'ensureTerrainProfile').resolves();
    findAllDataStub = Sinon.stub(getAllDataModule, 'default').resolves({});
    scheduleStub = Sinon.stub(xcQueue, 'scheduleFlightXcScoring').returns(true);
  });

  afterEach(() => {
    Sinon.restore();
  });

  it('does not rescore or clear XC data when the IGC is unchanged', async () => {
    const flight = existingFlight();
    Sinon.stub(Flight, 'findOne').resolves(flight);

    const result = await queryHandler(saveRequest(fullFlightData()));

    expect(result.error).to.equal(undefined);
    expect(findAllDataStub.calledOnce).to.equal(true);
    expect(flight.update.calledOnce).to.equal(true);
    expect(flight.update.firstCall.args[0].xcResults).to.equal(undefined);
    expect(scheduleStub.called).to.equal(false);
  });

  it('clears XC data and queues scoring when the IGC changes', async () => {
    const flight = existingFlight();
    Sinon.stub(Flight, 'findOne').resolves(flight);

    const result = await queryHandler(saveRequest(fullFlightData({ igc: 'different-igc' })));

    expect(result.error).to.equal(undefined);
    expect(flight.update.calledOnce).to.equal(true);
    expect(flight.update.firstCall.args[0].xcResults).to.equal(null);
    expect(flight.update.firstCall.args[0].terrainProfile).to.equal(null);
    expect(flight.update.firstCall.args[0].altitudeAboveGround).to.equal(null);
    expect(scheduleStub.calledOnce).to.equal(true);
    expect(scheduleStub.firstCall.args[0]).to.deep.equal({
      flightId: 5,
      pilotId: 1,
      igc: 'different-igc',
      launchType: 'foot'
    });
  });

  it('queues scoring for a new flight with an IGC', async () => {
    const created = {
      id: 9,
      pilotId: 1,
      igc: 'new-igc'
    };
    Sinon.stub(Flight, 'findOne').resolves(null);
    Sinon.stub(Flight, 'create').resolves(created);

    const result = await queryHandler(saveRequest(fullFlightData({
      id: undefined,
      igc: 'new-igc'
    })));

    expect(result.error).to.equal(undefined);
    expect(scheduleStub.calledOnce).to.equal(true);
    expect(scheduleStub.firstCall.args[0]).to.deep.equal({
      flightId: 9,
      pilotId: 1,
      igc: 'new-igc',
      launchType: 'foot'
    });
  });
});
