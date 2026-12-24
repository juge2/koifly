import { expect } from 'chai';
import Sinon from 'sinon';
import flightXcHandler from '../../src/server/handlers/flight-xc-handler';
import * as xcQueue from '../../src/server/helpers/xc-scoring-queue';
import Flight from '../../src/orm/models/flights';
import Site from '../../src/orm/models/sites';


function request(flightId) {
  return {
    auth: { credentials: { userId: 1 } },
    params: { flightId }
  };
}


describe('flight XC handler', () => {
  afterEach(() => {
    Sinon.restore();
  });

  it('returns stored profiles without recalculating', async () => {
    const storedProfiles = [ { id: 'xcontest', score: 42 } ];
    Sinon.stub(Flight, 'findOne').resolves({
      id: 10,
      pilotId: 1,
      igc: 'igc',
      xcResults: JSON.stringify(storedProfiles)
    });
    const scheduleStub = Sinon.stub(xcQueue, 'scheduleFlightXcScoring');

    const result = await flightXcHandler(request(10));

    expect(result).to.deep.equal({
      profiles: storedProfiles,
      calculating: false
    });
    expect(scheduleStub.called).to.equal(false);
  });

  it('queues background scoring when results are missing', async () => {
    Sinon.stub(Flight, 'findOne').resolves({
      id: 11,
      pilotId: 1,
      siteId: 2,
      igc: 'flight-igc',
      xcResults: null
    });
    Sinon.stub(Site, 'findByPk').resolves({ launchType: 'winch' });
    Sinon.stub(xcQueue, 'getXcScoringQueue').returns({ isActive: () => false });
    const scheduleStub = Sinon.stub(xcQueue, 'scheduleFlightXcScoring').returns(true);

    const result = await flightXcHandler(request(11));

    expect(result).to.deep.equal({
      profiles: null,
      calculating: true
    });
    expect(scheduleStub.calledOnce).to.equal(true);
    expect(scheduleStub.firstCall.args[0]).to.deep.equal({
      flightId: 11,
      pilotId: 1,
      igc: 'flight-igc',
      launchType: 'winch'
    });
  });

  it('reports unavailable scores when the flight has no IGC', async () => {
    Sinon.stub(Flight, 'findOne').resolves({
      id: 12,
      pilotId: 1,
      igc: null,
      xcResults: null
    });
    const scheduleStub = Sinon.stub(xcQueue, 'scheduleFlightXcScoring');

    const result = await flightXcHandler(request(12));

    expect(result).to.deep.equal({
      profiles: null,
      calculating: false
    });
    expect(scheduleStub.called).to.equal(false);
  });
});
