import { expect } from 'chai';
import Sinon from 'sinon';
import bulkHandler from '../../src/server/handlers/bulk-handler';
import * as getAllDataModule from '../../src/server/helpers/get-all-data';
import * as flightSharing from '../../src/server/helpers/flight-sharing';
import * as mediaAccess from '../../src/server/helpers/media-access';
import * as recalculateSiteFlights from '../../src/server/helpers/recalculate-site-flights';
import errorTypes from '../../src/errors/error-types';
import db from '../../src/orm/sequelize-db';
import Flight from '../../src/orm/models/flights';
import Glider from '../../src/orm/models/gliders';
import Pilot from '../../src/orm/models/pilots';
import Site from '../../src/orm/models/sites';


function bulkRequest(payload) {
  return {
    auth: { credentials: { userId: 1 } },
    payload
  };
}


function stubPilotAndTransaction() {
  Sinon.stub(Pilot, 'findByPk').resolves({ id: 1, userName: 'Alice' });
  Sinon.stub(db, 'transaction').callsFake(callback => Promise.resolve(callback('tx')));
  Sinon.stub(getAllDataModule, 'default').resolves({ flights: [] });
}


function modelRecord(values) {
  return Object.assign({
    update: Sinon.stub().resolves()
  }, values);
}


describe('bulk handler', () => {
  afterEach(() => {
    Sinon.restore();
  });

  it('bulk edits flight tags with add mode', async () => {
    stubPilotAndTransaction();
    const flight = modelRecord({ id: 10, pilotId: 1, tags: [ 'Old' ] });
    Sinon.stub(Flight, 'findAll').resolves([ flight ]);

    const result = await bulkHandler(bulkRequest({
      dataType: 'flight',
      operation: 'update',
      ids: [ 10 ],
      changes: { field: 'tags', mode: 'add', value: [ 'XC' ] }
    }));

    expect(result.affectedCount).to.equal(1);
    expect(flight.update.calledOnceWithExactly(
      { tags: ['Old', 'XC'] },
      { transaction: 'tx' }
    )).to.equal(true);
  });

  it('bulk updates flight visibility and groups', async () => {
    stubPilotAndTransaction();
    const memberships = Sinon.stub(flightSharing, 'validateGroupMemberships').resolves();
    const replaceGroups = Sinon.stub(flightSharing, 'replaceFlightGroups').resolves();
    const flight = modelRecord({ id: 10, pilotId: 1, visibility: 'me' });
    Sinon.stub(Flight, 'findAll').resolves([ flight ]);

    const result = await bulkHandler(bulkRequest({
      dataType: 'flight',
      operation: 'update',
      ids: [ 10 ],
      changes: { field: 'visibility', value: 'groups', groupIds: [ 5 ] }
    }));

    expect(result.error).to.equal(undefined);
    expect(memberships.calledOnceWithExactly(1, [ 5 ])).to.equal(true);
    expect(flight.update.calledWithExactly({ visibility: 'groups' }, { transaction: 'tx' }))
      .to.equal(true);
    expect(replaceGroups.calledWithExactly(10, [ 5 ], { transaction: 'tx' })).to.equal(true);
  });

  it('bulk deletes flights, media and sharing links', async () => {
    stubPilotAndTransaction();
    const flight = modelRecord({ id: 10, pilotId: 1 });
    Sinon.stub(Flight, 'findAll').resolves([ flight ]);
    Sinon.stub(mediaAccess, 'deleteMediaForFlight').resolves([ { id: 99 } ]);
    const deleteFiles = Sinon.stub(mediaAccess, 'deleteMediaFiles').resolves();
    Sinon.stub(flightSharing, 'replaceFlightGroups').resolves();

    const result = await bulkHandler(bulkRequest({
      dataType: 'flight',
      operation: 'delete',
      ids: [ 10 ]
    }));

    expect(result.error).to.equal(undefined);
    expect(flight.update.calledWithExactly({ see: false }, { transaction: 'tx' })).to.equal(true);
    expect(flightSharing.replaceFlightGroups.calledWithExactly(10, [], { transaction: 'tx' }))
      .to.equal(true);
    expect(deleteFiles.calledOnceWithExactly([ { id: 99 } ])).to.equal(true);
  });

  it('bulk edits owned sites and invalidates metrics when launch type changes', async () => {
    stubPilotAndTransaction();
    const clearMetrics = Sinon.stub(recalculateSiteFlights, 'clearSiteFlightsXcMetrics').resolves();
    const schedule = Sinon.stub(recalculateSiteFlights, 'scheduleSiteFlightsRecalculation');

    const site1 = modelRecord({ id: 3, pilotId: 1, launchType: 'foot' });
    const site2 = modelRecord({ id: 4, pilotId: 1, launchType: 'winch' });
    Sinon.stub(Site, 'findAll').resolves([site1, site2]);

    const result = await bulkHandler(bulkRequest({
      dataType: 'site',
      operation: 'update',
      ids: [3, 4],
      changes: { field: 'launchType', value: 'winch' }
    }));

    expect(result.error).to.equal(undefined);
    expect(site1.update.calledWithExactly({ launchType: 'winch' }, { transaction: 'tx' }))
      .to.equal(true);
    expect(clearMetrics.calledOnceWithExactly(3, { transaction: 'tx' })).to.equal(true);
    expect(schedule.calledOnceWithExactly(3)).to.equal(true);
  });

  it('bulk deletes owned sites and clears flight site references', async () => {
    stubPilotAndTransaction();
    const site = modelRecord({ id: 3, pilotId: 1 });
    Sinon.stub(Site, 'findAll').resolves([ site ]);
    const flightUpdate = Sinon.stub(Flight, 'update').resolves([ 2 ]);

    const result = await bulkHandler(bulkRequest({
      dataType: 'site',
      operation: 'delete',
      ids: [ 3 ]
    }));

    expect(result.error).to.equal(undefined);
    expect(site.update.calledWithExactly({ see: false }, { transaction: 'tx' })).to.equal(true);
    const [values, options] = flightUpdate.firstCall.args;
    expect(values).to.deep.equal({ siteId: null });
    expect(options.transaction).to.equal('tx');
    expect(Object.getOwnPropertySymbols(options.where.siteId).length).to.be.greaterThan(0);
  });

  it('bulk updates and deletes owned gliders', async () => {
    stubPilotAndTransaction();
    const glider = modelRecord({ id: 8, pilotId: 1 });
    Sinon.stub(Glider, 'findAll').resolves([ glider ]);
    const flightUpdate = Sinon.stub(Flight, 'update').resolves([ 1 ]);

    const updateResult = await bulkHandler(bulkRequest({
      dataType: 'glider',
      operation: 'update',
      ids: [ 8 ],
      changes: { field: 'inspectionIntervalMonths', value: '12' }
    }));
    expect(updateResult.error).to.equal(undefined);
    expect(glider.update.firstCall.args[0]).to.deep.equal({ inspectionIntervalMonths: 12 });

    const deleteResult = await bulkHandler(bulkRequest({
      dataType: 'glider',
      operation: 'delete',
      ids: [ 8 ]
    }));
    expect(deleteResult.error).to.equal(undefined);
    expect(glider.update.secondCall.args[0]).to.deep.equal({ see: false });
    expect(flightUpdate.firstCall.args[0]).to.deep.equal({ gliderId: null });
  });

  it('bulk updates glider type and manufacturer', async () => {
    stubPilotAndTransaction();
    const glider = modelRecord({ id: 8, pilotId: 1 });
    Sinon.stub(Glider, 'findAll').resolves([ glider ]);

    const typeResult = await bulkHandler(bulkRequest({
      dataType: 'glider',
      operation: 'update',
      ids: [ 8 ],
      changes: { field: 'gliderType', value: 'Paraglider' }
    }));
    expect(typeResult.error).to.equal(undefined);
    expect(glider.update.firstCall.args[0]).to.deep.equal({ gliderType: 'Paraglider' });

    const manufacturerResult = await bulkHandler(bulkRequest({
      dataType: 'glider',
      operation: 'update',
      ids: [ 8 ],
      changes: { field: 'manufacturer', value: 'Ozone' }
    }));
    expect(manufacturerResult.error).to.equal(undefined);
    expect(glider.update.secondCall.args[0]).to.deep.equal({ manufacturer: 'Ozone' });

    const invalidResult = await bulkHandler(bulkRequest({
      dataType: 'glider',
      operation: 'update',
      ids: [ 8 ],
      changes: { field: 'gliderType', value: 'Other' }
    }));
    expect(invalidResult.error.type).to.equal(errorTypes.VALIDATION_ERROR);
  });

  it('rejects ids that are not all owned before updating', async () => {
    stubPilotAndTransaction();
    Sinon.stub(Flight, 'findAll').resolves([ modelRecord({ id: 10, pilotId: 1 }) ]);

    const result = await bulkHandler(bulkRequest({
      dataType: 'flight',
      operation: 'delete',
      ids: [10, 11]
    }));

    expect(result.error.type).to.equal(errorTypes.RECORD_NOT_FOUND);
  });

  it('rejects bulk editing disallowed fields', async () => {
    stubPilotAndTransaction();

    const result = await bulkHandler(bulkRequest({
      dataType: 'flight',
      operation: 'update',
      ids: [ 10 ],
      changes: { field: 'igc', value: 'x' }
    }));

    expect(result.error.type).to.equal(errorTypes.VALIDATION_ERROR);
  });
});
