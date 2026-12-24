import { expect } from 'chai';
import Sinon from 'sinon';
import importFlightsHandler, { MAX_IMPORT_ROWS } from '../../src/server/handlers/import-flights-handler';
import errorTypes from '../../src/errors/error-types';
import Glider from '../../src/orm/models/gliders';
import Pilot from '../../src/orm/models/pilots';
import Site from '../../src/orm/models/sites';


function makeRequest(pilotId, csv) {
  return {
    auth: { credentials: { userId: pilotId } },
    payload: {
      encodedContent: 'data:text/csv;base64,' + Buffer.from(csv).toString('base64')
    }
  };
}


describe('flight import limits', () => {
  let pilotStub;

  beforeEach(() => {
    pilotStub = Sinon.stub(Pilot, 'findByPk').resolves({ altitudeUnit: 'meters' });
    Sinon.stub(Site, 'scope').returns({ findAll: () => Promise.resolve([]) });
    Sinon.stub(Glider, 'scope').returns({ findAll: () => Promise.resolve([]) });
  });

  afterEach(() => {
    Sinon.restore();
  });

  it('rejects a missing encodedContent payload', async () => {
    const result = await importFlightsHandler({
      auth: { credentials: { userId: 1 } },
      payload: {}
    });
    expect(result.error.type).to.equal(errorTypes.BAD_REQUEST);
  });

  it('rejects imports with too many rows', async () => {
    const header = 'date,airtime,altitude,site,launchAltitude,location,latitude,longitude,glider,remarks,tags';
    const rows = Array.from({ length: MAX_IMPORT_ROWS + 1 }, () => '2026-01-01,30,100,,0,,,,,').join('\n');
    const result = await importFlightsHandler(makeRequest(1, `${header}\n${rows}`));
    expect(result.error).to.be.an('object');
    expect(result.error.type).to.equal(errorTypes.VALIDATION_ERROR);
    expect(result.error.message).to.contain(`at most ${MAX_IMPORT_ROWS} flights`);
  });

  it('allows only one import at a time per pilot', async () => {
    let rejectLookup;
    pilotStub.returns(new Promise((resolve, reject) => {
      rejectLookup = reject;
    }));

    const first = importFlightsHandler(makeRequest(2, 'date\n2026-01-01'));
    const second = await importFlightsHandler(makeRequest(2, 'date\n2026-01-01'));
    expect(second.error.type).to.equal(errorTypes.VALIDATION_ERROR);
    expect(second.error.message).to.contain('already in progress');

    rejectLookup(new Error('database unavailable'));
    const firstResult = await first;
    expect(firstResult.error).to.be.an('object');
  });
});
