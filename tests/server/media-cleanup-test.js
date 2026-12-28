import { expect } from 'chai';
import Sinon from 'sinon';
import getAccessibleFlight from '../../src/server/helpers/get-accessible-flight';
import {
  deleteMediaFiles,
  deleteMediaForFlight,
  getOwnedFlight,
  touchFlight
} from '../../src/server/helpers/media-access';
import * as storageManager from '../../src/server/media/storage-manager';
import Flight from '../../src/orm/models/flights';
import Media from '../../src/orm/models/media';


describe('lightweight flight access helpers', () => {
  afterEach(() => {
    Sinon.restore();
  });

  it('adds id and pilotId to requested flight attributes', async () => {
    const findStub = Sinon.stub(Flight, 'findOne').resolves({ id: 5, pilotId: 1, siteId: 2 });

    await getAccessibleFlight(1, 5, { attributes: ['siteId', 'igc'] });

    expect(findStub.firstCall.args[0].attributes).to.deep.equal([
      'id', 'pilotId', 'visibility', 'siteId', 'igc'
    ]);
  });

  it('loads only lightweight fields for owned-flight media checks', async () => {
    const findStub = Sinon.stub(Flight, 'findOne').resolves({ id: 5, pilotId: 1 });

    const flight = await getOwnedFlight(1, 5);

    expect(flight.id).to.equal(5);
    expect(findStub.firstCall.args[0].attributes).to.deep.equal(['id', 'pilotId', 'visibility']);
  });

  it('touchFlight loads only the date for light records', async () => {
    const findStub = Sinon.stub(Flight, 'findByPk').resolves({
      id: 5,
      date: '2026-01-01'
    });
    const updateStub = Sinon.stub(Flight, 'update').resolves([ 1 ]);

    await touchFlight({ id: 5 });

    expect(findStub.firstCall.args[0]).to.equal(5);
    expect(findStub.firstCall.args[1].attributes).to.deep.equal(['id', 'date']);
    expect(updateStub.calledOnce).to.equal(true);
  });
});


describe('deleted flight media cleanup', () => {
  afterEach(() => {
    Sinon.restore();
  });

  it('soft-deletes all visible media for a deleted flight in the transaction', async () => {
    const records = [
      { id: 1, source: 'upload', storageId: 'main', storageKey: 'key-1' }
    ];
    const findAllStub = Sinon.stub(Media, 'findAll').resolves(records);
    const updateStub = Sinon.stub(Media, 'update').resolves([ 1 ]);

    const result = await deleteMediaForFlight(5, { transaction: 'tx' });

    expect(result).to.equal(records);
    expect(findAllStub.firstCall.args[0].where).to.deep.equal({
      flightId: 5,
      see: true
    });
    expect(findAllStub.firstCall.args[0].transaction).to.equal('tx');
    expect(updateStub.firstCall.args[0]).to.deep.equal({ see: false });
    expect(updateStub.firstCall.args[1].transaction).to.equal('tx');
  });

  it('removes uploaded files and clears their storage keys', async () => {
    const deleteFile = Sinon.stub().resolves(true);
    Sinon.stub(storageManager, 'getMediaStorage').resolves({ delete: deleteFile });
    const mediaUpdate = Sinon.stub(Media, 'update').resolves([ 1 ]);

    await deleteMediaFiles([
      { id: 1, source: 'upload', storageId: 'main', storageKey: 'key-1' },
      { id: 2, source: 'external', storageId: null, storageKey: null }
    ]);

    expect(deleteFile.calledOnceWithExactly('key-1')).to.equal(true);
    expect(mediaUpdate.calledOnce).to.equal(true);
    expect(mediaUpdate.firstCall.args[0]).to.deep.equal({
      storageId: null,
      storageKey: null
    });
    expect(mediaUpdate.firstCall.args[1].where).to.deep.equal({ id: 1 });
  });
});
