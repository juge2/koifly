import { expect } from 'chai';
import Sinon from 'sinon';
import queryHandler from '../../src/server/handlers/query-handler';
import errorTypes from '../../src/errors/error-types';
import Flight from '../../src/orm/models/flights';
import Glider from '../../src/orm/models/gliders';
import Pilot from '../../src/orm/models/pilots';
import Site from '../../src/orm/models/sites';
import { MAX_TAGS, MAX_TAG_LENGTH } from '../../src/utils/tags';


function saveRequest(dataType, data) {
  return {
    method: 'post',
    auth: { credentials: { userId: 1 } },
    payload: {
      pilotId: 1,
      dataType,
      data,
      lastModified: null
    }
  };
}


describe('query handler tag validation', () => {
  let createStubs;

  beforeEach(() => {
    Sinon.stub(Pilot, 'findByPk').resolves({ id: 1, altitudeUnit: 'meters' });
    createStubs = [
      Sinon.stub(Flight, 'create').resolves({ id: 1 }),
      Sinon.stub(Site, 'create').resolves({ id: 1 }),
      Sinon.stub(Glider, 'create').resolves({ id: 1 })
    ];
  });

  afterEach(() => {
    Sinon.restore();
  });

  ['flight', 'site', 'glider'].forEach(dataType => {
    it(`rejects too many tags when saving a ${dataType}`, async () => {
      const tags = Array.from({ length: MAX_TAGS + 1 }, (value, index) => `tag${index}`);
      const result = await queryHandler(saveRequest(dataType, { tags }));
      expect(result.error).to.be.an('object');
      expect(result.error.type).to.equal(errorTypes.VALIDATION_ERROR);
      expect(result.error.message).to.contain('cannot have more than');
      createStubs.forEach(stub => expect(stub.called).to.equal(false));
    });

    it(`rejects an overlong tag when saving a ${dataType}`, async () => {
      const tags = [ 'x'.repeat(MAX_TAG_LENGTH + 1) ];
      const result = await queryHandler(saveRequest(dataType, { tags }));
      expect(result.error).to.be.an('object');
      expect(result.error.type).to.equal(errorTypes.VALIDATION_ERROR);
      expect(result.error.message).to.contain('at most');
      createStubs.forEach(stub => expect(stub.called).to.equal(false));
    });
  });
});
