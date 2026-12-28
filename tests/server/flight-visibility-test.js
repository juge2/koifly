import { expect } from 'chai';
import Sinon from 'sinon';
import queryHandler from '../../src/server/handlers/query-handler';
import * as getAllDataModule from '../../src/server/helpers/get-all-data';
import * as terrainProfile from '../../src/server/helpers/terrain-profile';
import {
  attachGroupIdsToFlights,
  normalizeFlightVisibility,
  normalizeGroupIds
} from '../../src/server/helpers/flight-sharing';
import errorTypes from '../../src/errors/error-types';
import db from '../../src/orm/sequelize-db';
import Flight from '../../src/orm/models/flights';
import FlightGroup from '../../src/orm/models/flight-groups';
import GroupMember from '../../src/orm/models/group-members';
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


function flightData(overrides = {}) {
  return Object.assign({
    date: '2026-01-01',
    time: null,
    siteId: null,
    altitude: 1000,
    airtime: 60,
    gliderId: null,
    remarks: '',
    tags: [],
    igc: null,
    igcFileName: null
  }, overrides);
}


function stubCommonSave() {
  Sinon.stub(Pilot, 'findByPk').resolves({
    id: 1,
    altitudeUnit: 'meters',
    excludeTowClimb: true
  });
  Sinon.stub(Site, 'findByPk').resolves({ launchType: 'foot' });
  Sinon.stub(terrainProfile, 'ensureTerrainProfile').resolves();
  Sinon.stub(getAllDataModule, 'default').resolves({});
}


describe('flight sharing helpers', () => {
  it('validates visibility and group id lists', () => {
    expect(normalizeFlightVisibility(undefined)).to.equal('me');
    expect(normalizeFlightVisibility('groups')).to.equal('groups');
    expect(normalizeGroupIds(['5', 5, 7])).to.deep.equal([5, 7]);

    let error;
    try {
      normalizeFlightVisibility('everyone');
    } catch (e) {
      error = e;
    }
    expect(error.type).to.equal(errorTypes.VALIDATION_ERROR);

    error = null;
    try {
      normalizeGroupIds([ 0 ]);
    } catch (e) {
      error = e;
    }
    expect(error.type).to.equal(errorTypes.VALIDATION_ERROR);
  });

  it('attaches group ids to group-visible flights in one batch', async () => {
    const findAll = Sinon.stub(FlightGroup, 'findAll').resolves([
      { flightId: 10, groupId: 5 },
      { flightId: 10, groupId: 6 },
      { flightId: 11, groupId: 6 }
    ]);
    const flights = [
      { id: 10, visibility: 'groups' },
      { id: 11, visibility: 'groups' },
      { id: 12, visibility: 'me' }
    ];

    await attachGroupIdsToFlights(flights);

    expect(findAll.calledOnce).to.equal(true);
    expect(flights[0].groupIds).to.deep.equal([5, 6]);
    expect(flights[1].groupIds).to.deep.equal([ 6 ]);
    expect(flights[2].groupIds).to.deep.equal([]);
  });
});


describe('flight visibility saves', () => {
  afterEach(() => {
    Sinon.restore();
  });

  it('saves group visibility and replaces flight-group links', async () => {
    stubCommonSave();
    Sinon.stub(db, 'transaction').callsFake(callback => Promise.resolve(callback('tx')));
    Sinon.stub(GroupMember, 'findAll').resolves([{ groupId: 5 }, { groupId: 7 }]);
    const created = { id: 9, pilotId: 1, visibility: 'groups' };
    const createStub = Sinon.stub(Flight, 'create').resolves(created);
    const destroyStub = Sinon.stub(FlightGroup, 'destroy').resolves();
    const bulkCreateStub = Sinon.stub(FlightGroup, 'bulkCreate').resolves();

    const result = await queryHandler(saveRequest(flightData({
      visibility: 'groups',
      groupIds: [5, 7]
    })));

    expect(result.error).to.equal(undefined);
    expect(createStub.firstCall.args[0].visibility).to.equal('groups');
    expect(createStub.firstCall.args[1]).to.deep.equal({ transaction: 'tx' });
    expect(destroyStub.calledOnce).to.equal(true);
    expect(destroyStub.firstCall.args[0]).to.deep.equal({
      where: { flightId: 9 },
      transaction: 'tx'
    });
    expect(bulkCreateStub.firstCall.args[0]).to.deep.equal([
      { flightId: 9, groupId: 5 },
      { flightId: 9, groupId: 7 }
    ]);
  });

  it('rejects sharing with a group the pilot does not belong to', async () => {
    stubCommonSave();
    Sinon.stub(db, 'transaction').callsFake(callback => Promise.resolve(callback('tx')));
    Sinon.stub(GroupMember, 'findAll').resolves([ { groupId: 5 } ]);
    const createStub = Sinon.stub(Flight, 'create').resolves({ id: 9 });

    const result = await queryHandler(saveRequest(flightData({
      visibility: 'groups',
      groupIds: [5, 7]
    })));

    expect(result.error.type).to.equal(errorTypes.VALIDATION_ERROR);
    expect(result.error.message).to.contain('groups you belong to');
    expect(createStub.called).to.equal(false);
  });

  it('requires at least one group when saving group visibility', async () => {
    stubCommonSave();
    const createStub = Sinon.stub(Flight, 'create').resolves({ id: 9 });

    const result = await queryHandler(saveRequest(flightData({
      visibility: 'groups',
      groupIds: []
    })));

    expect(result.error.type).to.equal(errorTypes.VALIDATION_ERROR);
    expect(result.error.message).to.contain('at least one group');
    expect(createStub.called).to.equal(false);
  });

  it('clears group links when visibility changes to me', async () => {
    stubCommonSave();
    Sinon.stub(db, 'transaction').callsFake(callback => Promise.resolve(callback('tx')));
    const existingFlight = {
      id: 9,
      pilotId: 1,
      siteId: null,
      igc: null,
      visibility: 'groups',
      xcResults: null
    };
    existingFlight.update = Sinon.stub().callsFake(changes => {
      Object.assign(existingFlight, changes);
      return Promise.resolve(existingFlight);
    });
    Sinon.stub(Flight, 'findOne').resolves(existingFlight);
    const destroyStub = Sinon.stub(FlightGroup, 'destroy').resolves();
    const bulkCreateStub = Sinon.stub(FlightGroup, 'bulkCreate').resolves();

    const result = await queryHandler(saveRequest(flightData({
      id: 9,
      visibility: 'me',
      groupIds: []
    })));

    expect(result.error).to.equal(undefined);
    expect(existingFlight.update.firstCall.args[0].visibility).to.equal('me');
    expect(destroyStub.calledOnce).to.equal(true);
    expect(bulkCreateStub.called).to.equal(false);
  });

  it('rejects invalid visibility values', async () => {
    stubCommonSave();
    const findStub = Sinon.stub(Flight, 'findOne').resolves(null);

    const result = await queryHandler(saveRequest(flightData({
      visibility: 'friends'
    })));

    expect(result.error.type).to.equal(errorTypes.VALIDATION_ERROR);
    expect(result.error.message).to.contain('visibility');
    expect(findStub.called).to.equal(false);
  });
});
