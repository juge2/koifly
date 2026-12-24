import { expect } from 'chai';
import Sinon from 'sinon';
import { clearSiteFlightsXcMetrics } from '../../src/server/helpers/recalculate-site-flights';
import Flight from '../../src/orm/models/flights';


describe('site XC recalculation', () => {
  afterEach(() => {
    Sinon.restore();
  });

  it('clears stored XC data for flights at the site inside the transaction', async () => {
    const updateStub = Sinon.stub(Flight, 'update').resolves([ 2 ]);

    await clearSiteFlightsXcMetrics(4, { transaction: 'tx' });

    expect(updateStub.calledOnce).to.equal(true);
    expect(updateStub.firstCall.args[0]).to.deep.equal({
      xcDistance: null,
      xcCategory: null,
      xcScoreXcontest: null,
      xcScoreDhvxc: null,
      xcScoreOlcphg: null,
      xcScoreFfvl: null,
      xcResults: null
    });
    expect(updateStub.firstCall.args[1].transaction).to.equal('tx');
    expect(updateStub.firstCall.args[1].validate).to.equal(false);
  });
});
