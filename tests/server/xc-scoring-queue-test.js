import { expect } from 'chai';
import Sinon from 'sinon';
import {
  EMPTY_XC_METRICS,
  applyXcScoringResult,
  createXcScoringQueue
} from '../../src/server/helpers/xc-scoring-queue';
import Flight from '../../src/orm/models/flights';
import Site from '../../src/orm/models/sites';


describe('XC scoring queue', () => {
  it('coalesces newer jobs for the same flight and discards stale results', async () => {
    let releaseFirst;
    const firstGate = new Promise(resolve => {
      releaseFirst = resolve;
    });
    const runCalls = [];
    const applied = [];
    const queue = createXcScoringQueue({
      runScoring: job => {
        runCalls.push(job);
        if (runCalls.length === 1) {
          return firstGate.then(() => ({
            xcMetrics: { xcResults: JSON.stringify([ { id: 'xcontest', score: 1 } ]) }
          }));
        }
        return Promise.resolve({
          xcMetrics: { xcResults: JSON.stringify([ { id: 'xcontest', score: 2 } ]) }
        });
      },
      applyResult: (job, result) => {
        applied.push({ job, result });
      }
    });

    try {
      expect(queue.enqueue({
        flightId: 1,
        pilotId: 1,
        igc: 'first-igc',
        launchType: 'foot'
      })).to.equal(true);
      expect(queue.enqueue({
        flightId: 1,
        pilotId: 1,
        igc: 'second-igc',
        launchType: 'foot'
      })).to.equal(true);

      releaseFirst();
      await queue.waitForFlight(1);

      expect(runCalls.map(job => job.igc)).to.deep.equal(['first-igc', 'second-igc']);
      expect(applied).to.have.length(1);
      expect(applied[0].job.igc).to.equal('second-igc');
    } finally {
      queue.stop();
    }
  });

  it('bounds the queue and jobs per pilot', async () => {
    let release;
    const gate = new Promise(resolve => {
      release = resolve;
    });
    const queue = createXcScoringQueue({
      runScoring: () => gate,
      applyResult: () => true,
      maxJobsPerPilot: 1,
      maxQueueSize: 1
    });

    try {
      expect(queue.enqueue({
        flightId: 1,
        pilotId: 1,
        igc: 'a',
        launchType: 'foot'
      })).to.equal(true);
      expect(queue.enqueue({
        flightId: 2,
        pilotId: 1,
        igc: 'b',
        launchType: 'foot'
      })).to.equal(false);
      expect(queue.enqueue({
        flightId: 3,
        pilotId: 2,
        igc: 'c',
        launchType: 'foot'
      })).to.equal(true);
      expect(queue.enqueue({
        flightId: 4,
        pilotId: 3,
        igc: 'd',
        launchType: 'foot'
      })).to.equal(false);

      release();
      await queue.waitForFlight(1);
      await queue.waitForFlight(3);
    } finally {
      queue.stop();
    }
  });

  it('reports scoring errors from the worker thread', async function() {
    // eslint-disable-next-line no-invalid-this
    this.timeout(10000);
    let appliedResult = null;
    const queue = createXcScoringQueue({
      applyResult: (job, result) => {
        appliedResult = result;
      }
    });

    try {
      expect(queue.enqueue({
        flightId: 99,
        pilotId: 1,
        igc: 'AXXXRANDOM\nHFDTE010124\nLXXX\n',
        launchType: 'foot'
      })).to.equal(true);
      await queue.waitForFlight(99);

      expect(appliedResult).to.be.an('object');
      expect(appliedResult.xcError).to.be.a('string');
    } finally {
      queue.stop();
    }
  });
});


describe('applyXcScoringResult', () => {
  let flightFindStub;
  let siteFindStub;
  let flightUpdateStub;
  const flight = {
    id: 5,
    pilotId: 1,
    siteId: 2,
    igc: 'current-igc'
  };

  beforeEach(() => {
    flightFindStub = Sinon.stub(Flight, 'findByPk').resolves(flight);
    siteFindStub = Sinon.stub(Site, 'findByPk').resolves({ launchType: 'winch' });
    flightUpdateStub = Sinon.stub(Flight, 'update').resolves([ 1 ]);
  });

  afterEach(() => {
    Sinon.restore();
  });

  it('stores XC metrics and recalculated flight metrics when current', async () => {
    const result = await applyXcScoringResult({
      flightId: 5,
      igc: 'current-igc',
      launchType: 'winch',
      includeFlightMetrics: true
    }, {
      metrics: { groundDistance: 1000 },
      xcMetrics: { xcResults: JSON.stringify([]) }
    });

    expect(result).to.equal(true);
    expect(siteFindStub.calledOnce).to.equal(true);
    expect(flightUpdateStub.calledOnce).to.equal(true);
    expect(flightUpdateStub.firstCall.args[0]).to.deep.equal({
      groundDistance: 1000,
      xcResults: JSON.stringify([])
    });
  });

  it('stores a terminal empty result when the worker cannot score', async () => {
    const result = await applyXcScoringResult({
      flightId: 5,
      igc: 'current-igc',
      launchType: 'winch'
    }, {
      xcError: 'bad track'
    });

    expect(result).to.equal(true);
    expect(flightUpdateStub.firstCall.args[0]).to.deep.equal(EMPTY_XC_METRICS);
  });

  it('skips a stale result after the IGC changed', async () => {
    flightFindStub.resolves(Object.assign({}, flight, { igc: 'newer-igc' }));
    const result = await applyXcScoringResult({
      flightId: 5,
      igc: 'current-igc',
      launchType: 'winch'
    }, {
      xcMetrics: { xcResults: JSON.stringify([]) }
    });

    expect(result).to.equal(false);
    expect(flightUpdateStub.called).to.equal(false);
  });

  it('skips a stale result after the site launch type changed', async () => {
    siteFindStub.resolves({ launchType: 'foot' });
    const result = await applyXcScoringResult({
      flightId: 5,
      igc: 'current-igc',
      launchType: 'winch'
    }, {
      xcMetrics: { xcResults: JSON.stringify([]) }
    });

    expect(result).to.equal(false);
    expect(flightUpdateStub.called).to.equal(false);
  });
});
