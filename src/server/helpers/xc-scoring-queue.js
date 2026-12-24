import { Worker } from 'worker_threads';
import path from 'path';
import Flight from '../../orm/models/flights';
import Site from '../../orm/models/sites';


const WORKER_PATH = path.join(__dirname, '..', 'workers', 'xc-scoring-worker.js');
export const MAX_QUEUE_SIZE = 1000;
export const MAX_JOBS_PER_PILOT = 50;

export const EMPTY_XC_METRICS = Object.freeze({
  xcDistance: null,
  xcCategory: null,
  xcScoreXcontest: null,
  xcScoreDhvxc: null,
  xcScoreOlcphg: null,
  xcScoreFfvl: null,
  xcResults: '[]'
});


function getPilotKey(pilotId) {
  return pilotId === undefined || pilotId === null ? 'unknown' : String(pilotId);
}


/**
 * Spawns a single persistent worker thread lazily and sends one scoring job at
 * a time. The worker is unreferenced while idle so it does not keep a short
 * lived process alive.
 * @returns {function}
 */
function createWorkerRunner() {
  let worker = null;
  let nextMessageId = 1;
  const pending = new Map();

  const failPending = error => {
    pending.forEach(callbacks => callbacks.reject(error));
    pending.clear();
  };

  const ensureWorker = () => {
    if (worker) {
      return worker;
    }

    const currentWorker = new Worker(WORKER_PATH);
    worker = currentWorker;
    currentWorker.unref();

    currentWorker.on('message', message => {
      const callbacks = pending.get(message && message.id);
      if (!callbacks) {
        return;
      }
      pending.delete(message.id);
      if (message.error) {
        callbacks.reject(new Error(message.error));
      } else {
        callbacks.resolve(message.result || {});
      }
      if (!pending.size) {
        currentWorker.unref();
      }
    });

    currentWorker.on('error', error => {
      if (worker === currentWorker) {
        worker = null;
      }
      failPending(error);
    });

    currentWorker.on('exit', code => {
      if (worker === currentWorker) {
        worker = null;
      }
      if (code !== 0) {
        failPending(new Error(`XC scoring worker stopped with exit code ${code}.`));
      }
    });

    return currentWorker;
  };

  const runScoring = job => new Promise((resolve, reject) => {
    const currentWorker = ensureWorker();
    const id = nextMessageId;
    nextMessageId++;
    pending.set(id, { resolve, reject });
    currentWorker.ref();
    currentWorker.postMessage({
      id,
      igc: job.igc,
      launchType: job.launchType,
      includeFlightMetrics: Boolean(job.includeFlightMetrics),
      pilotOptions: job.pilotOptions
    });
  });

  runScoring.stop = () => {
    const currentWorker = worker;
    worker = null;
    failPending(new Error('XC scoring queue stopped.'));
    if (currentWorker) {
      currentWorker.terminate().catch(() => {});
    }
  };

  return runScoring;
}


async function getFlightLaunchType(siteId) {
  if (!siteId) {
    return 'foot';
  }
  const site = await Site.findByPk(siteId, { attributes: [ 'launchType' ] });
  return site && site.launchType ? site.launchType : 'foot';
}


/**
 * Writes a completed worker result to the flight, checking that the IGC and
 * launch type are still current so a stale job cannot overwrite a newer edit.
 * @param {object} job
 * @param {object} result
 * @returns {Promise<boolean>}
 */
export async function applyXcScoringResult(job, result) {
  const flight = await Flight.findByPk(job.flightId, {
    attributes: ['id', 'pilotId', 'siteId', 'igc']
  });

  if (!flight || flight.igc !== job.igc) {
    return false;
  }

  const launchType = await getFlightLaunchType(flight.siteId);
  if (launchType !== job.launchType) {
    return false;
  }

  const updates = {};
  if (job.includeFlightMetrics && result && result.metrics) {
    Object.assign(updates, result.metrics);
  }
  if (result && result.xcMetrics) {
    Object.assign(updates, result.xcMetrics);
  } else {
    // A malformed or unscoreable track gets a terminal empty result instead of
    // being retried on every flight view request.
    Object.assign(updates, EMPTY_XC_METRICS);
  }

  if (!Object.keys(updates).length) {
    return false;
  }

  const [ updatedCount ] = await Flight.update(updates, {
    where: { id: flight.id },
    validate: false
  });
  return updatedCount > 0;
}


/**
 * Bounded, deduplicating queue for one background XC scoring worker.
 * Jobs are keyed by flight id; editing a flight while it is queued or being
 * scored coalesces to the newest payload and stale results are discarded.
 */
export function createXcScoringQueue(options = {}) {
  const runScoring = options.runScoring || createWorkerRunner();
  const applyResult = options.applyResult || applyXcScoringResult;
  const maxQueueSize = options.maxQueueSize || MAX_QUEUE_SIZE;
  const maxJobsPerPilot = options.maxJobsPerPilot || MAX_JOBS_PER_PILOT;
  const logger = options.logger || console;

  const queue = [];
  const pending = new Map();
  const latestVersions = new Map();
  const pilotCounts = new Map();
  const waiters = new Map();
  let running = null;
  let processing = false;

  const getPilotCount = pilotId => pilotCounts.get(getPilotKey(pilotId)) || 0;
  const incrementPilotCount = pilotId => {
    const key = getPilotKey(pilotId);
    pilotCounts.set(key, (pilotCounts.get(key) || 0) + 1);
  };
  const decrementPilotCount = pilotId => {
    const key = getPilotKey(pilotId);
    const next = (pilotCounts.get(key) || 0) - 1;
    if (next <= 0) {
      pilotCounts.delete(key);
    } else {
      pilotCounts.set(key, next);
    }
  };
  const isKeyActive = key => pending.has(key) || Boolean(running && running.key === key);
  const notifyWaiters = key => {
    if (isKeyActive(key)) {
      return;
    }
    const callbacks = waiters.get(key);
    if (callbacks) {
      waiters.delete(key);
      callbacks.forEach(resolve => resolve());
    }
  };

  const processQueue = async () => {
    if (processing) {
      return;
    }
    processing = true;

    try {
      while (queue.length) {
        const key = queue.shift();
        const job = pending.get(key);
        if (!job) {
          continue;
        }
        pending.delete(key);
        running = job;

        let result;
        try {
          result = await runScoring(job);
        } catch (error) {
          result = {
            xcError: error && error.message ? error.message : 'XC scoring failed.'
          };
        }

        try {
          if (latestVersions.get(key) === job.version && !pending.has(key)) {
            await applyResult(job, result);
          }
        } catch (error) {
          logger.error('Failed to apply XC scoring result:', error);
        } finally {
          if (latestVersions.get(key) === job.version) {
            latestVersions.delete(key);
          }
          running = null;
          decrementPilotCount(job.pilotId);
          notifyWaiters(key);
        }
      }
    } finally {
      processing = false;
      if (queue.length) {
        processQueue().catch(error => logger.error('XC scoring queue failed:', error));
      }
    }
  };

  return {
    /**
     * @param {object} job
     * @param {number|string} job.flightId
     * @param {number|string} job.pilotId
     * @param {string} job.igc
     * @param {string} job.launchType
     * @param {boolean} [job.includeFlightMetrics]
     * @param {object} [job.pilotOptions]
     * @param {boolean} [job.ignorePilotLimit]
     * @returns {boolean} - whether the job was accepted
     */
    enqueue(job) {
      if (!job ||
        job.flightId === undefined ||
        job.flightId === null ||
        typeof job.igc !== 'string' ||
        !job.igc
      ) {
        return false;
      }

      const key = String(job.flightId);
      const existing = pending.get(key);
      if (!existing) {
        if (queue.length >= maxQueueSize) {
          return false;
        }
        if (!job.ignorePilotLimit && getPilotCount(job.pilotId) >= maxJobsPerPilot) {
          return false;
        }
        incrementPilotCount(job.pilotId);
      } else if (existing.pilotId !== job.pilotId) {
        decrementPilotCount(existing.pilotId);
        incrementPilotCount(job.pilotId);
      }

      const version = (latestVersions.get(key) || 0) + 1;
      latestVersions.set(key, version);
      const nextJob = Object.assign({}, job, { key, version });

      if (existing) {
        pending.set(key, nextJob);
      } else {
        pending.set(key, nextJob);
        queue.push(key);
        processQueue().catch(error => logger.error('XC scoring queue failed:', error));
      }

      return true;
    },

    isActive(flightId) {
      return isKeyActive(String(flightId));
    },

    waitForFlight(flightId) {
      const key = String(flightId);
      if (!isKeyActive(key)) {
        return Promise.resolve();
      }
      return new Promise(resolve => {
        const list = waiters.get(key) || [];
        list.push(resolve);
        waiters.set(key, list);
      });
    },

    stop() {
      queue.length = 0;
      pending.clear();
      latestVersions.clear();
      pilotCounts.clear();
      const allWaiters = [];
      waiters.forEach(list => allWaiters.push(...list));
      waiters.clear();
      allWaiters.forEach(resolve => resolve());
      if (typeof runScoring.stop === 'function') {
        runScoring.stop();
      }
    }
  };
}


let defaultQueue = null;


export function getXcScoringQueue() {
  if (!defaultQueue) {
    defaultQueue = createXcScoringQueue();
  }
  return defaultQueue;
}


export function scheduleFlightXcScoring(job) {
  if (!job || !job.igc) {
    return false;
  }
  return getXcScoringQueue().enqueue(job);
}


export function waitForFlightXcScoring(flightId) {
  return getXcScoringQueue().waitForFlight(flightId);
}


export function resetXcScoringQueueForTests() {
  if (defaultQueue) {
    defaultQueue.stop();
    defaultQueue = null;
  }
}
