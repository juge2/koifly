import Sequelize from 'sequelize';
import Flight from '../../orm/models/flights';
import Pilot from '../../orm/models/pilots';
import Site from '../../orm/models/sites';
import getFlightMetrics from './get-flight-metrics';
import xcScoringService from '../../services/xc-scoring-service';
import { getXcScoringQueue } from './xc-scoring-queue';

const { Op } = Sequelize;
const SITE_RECALC_BATCH_SIZE = 20;
const siteRecalculations = new Map();


/**
 * Recalculates launch-dependent metrics and XC scores for all flights at a site.
 * This is needed when the site's launch type changes between foot and winch.
 * @param {number} siteId
 * @param {object} [options]
 * @param {object} [options.transaction] - sequelize transaction
 * @returns {Promise.<number>} - number of recalculated flights
 */
export default async function recalculateSiteFlights(siteId, { transaction } = {}) {
  const site = await Site.findByPk(siteId, {
    attributes: [ 'launchType' ],
    transaction
  });
  const launchType = (site && site.launchType) ? site.launchType : 'foot';

  const flights = await Flight.findAll({
    where: {
      siteId,
      igc: { [Op.ne]: null }
    },
    attributes: ['id', 'pilotId', 'igc'],
    transaction
  });

  if (!flights.length) {
    return 0;
  }

  const pilotIds = [ ...new Set(flights.map(flight => flight.pilotId)) ];
  const pilots = await Pilot.findAll({
    where: { id: { [Op.in]: pilotIds } },
    attributes: ['id', 'altitudeUnit', 'excludeTowClimb'],
    transaction
  });
  const pilotsById = pilots.reduce((result, pilot) => {
    result[pilot.id] = pilot;
    return result;
  }, {});

  let processed = 0;

  for (const flight of flights) {
    const pilot = pilotsById[flight.pilotId] || {};

    try {
      const metrics = getFlightMetrics(flight.igc, {
        altitudeUnit: pilot.altitudeUnit || 'meters',
        launchType,
        excludeTowClimb: pilot.excludeTowClimb
      });
      const xcMetrics = xcScoringService.getMetricsForIgc(flight.igc, { launchType });

      await flight.update(Object.assign({}, metrics, xcMetrics), {
        transaction,
        validate: false
      });
      processed++;
    } catch (error) {
      // Keep existing metrics if the IGC file can't be parsed.
    }
  }

  return processed;
}

/**
 * Clears stored XC metrics for all flights at a site so the UI shows them as
 * calculating while the background worker rescores with the new launch type.
 * @param {number} siteId
 * @param {object} [options]
 * @param {object} [options.transaction]
 * @returns {Promise}
 */
export function clearSiteFlightsXcMetrics(siteId, { transaction } = {}) {
  return Flight.update({
    xcDistance: null,
    xcCategory: null,
    xcScoreXcontest: null,
    xcScoreDhvxc: null,
    xcScoreOlcphg: null,
    xcScoreFfvl: null,
    xcResults: null
  }, {
    where: {
      siteId,
      igc: { [Op.ne]: null }
    },
    transaction,
    validate: false
  });
}


async function recalculateSiteInBackground(siteId, state, generation) {
  let lastFlightId = 0;
  const queue = getXcScoringQueue();

  for (;;) {
    if (state.generation !== generation) {
      return;
    }

    const site = await Site.findByPk(siteId, { attributes: ['id', 'launchType'] });
    if (!site) {
      return;
    }
    const launchType = site.launchType || 'foot';

    const flights = await Flight.findAll({
      where: {
        siteId,
        igc: { [Op.ne]: null },
        id: { [Op.gt]: lastFlightId }
      },
      attributes: ['id', 'pilotId', 'igc'],
      order: [ ['id', 'ASC'] ],
      limit: SITE_RECALC_BATCH_SIZE
    });

    if (!flights.length) {
      return;
    }

    const pilotIds = [ ...new Set(flights.map(flight => flight.pilotId)) ];
    const pilots = await Pilot.findAll({
      where: { id: { [Op.in]: pilotIds } },
      attributes: ['id', 'altitudeUnit', 'excludeTowClimb']
    });
    const pilotsById = pilots.reduce((result, pilot) => {
      result[pilot.id] = pilot;
      return result;
    }, {});

    for (const flight of flights) {
      if (state.generation !== generation) {
        return;
      }

      const pilot = pilotsById[flight.pilotId] || {};
      const job = {
        flightId: flight.id,
        pilotId: flight.pilotId,
        igc: flight.igc,
        launchType,
        includeFlightMetrics: true,
        ignorePilotLimit: true,
        pilotOptions: {
          altitudeUnit: pilot.altitudeUnit || 'meters',
          excludeTowClimb: pilot.excludeTowClimb
        }
      };

      let queued = false;
      while (!queued) {
        if (state.generation !== generation) {
          return;
        }
        queued = queue.enqueue(job);
        if (!queued) {
          // The queue is temporarily full; retry this flight before moving on.
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
      }

      await queue.waitForFlight(flight.id);
      if (state.generation !== generation) {
        return;
      }
      lastFlightId = flight.id;
    }
  }
}


/**
 * Schedules background recalculation of all flights at a site after its
 * launch type changes. Repeated edits supersede an in-flight run.
 * @param {number} siteId
 */
export function scheduleSiteFlightsRecalculation(siteId) {
  if (!siteId) {
    return;
  }

  const key = String(siteId);
  let state = siteRecalculations.get(key);
  if (!state) {
    state = { generation: 0, running: false };
    siteRecalculations.set(key, state);
  }

  state.generation += 1;
  if (state.running) {
    return;
  }

  state.running = true;
  const run = async () => {
    try {
      let generation;
      do {
        generation = state.generation;
        await recalculateSiteInBackground(siteId, state, generation);
      } while (state.generation !== generation);
    } catch (error) {
      // eslint-disable-next-line no-console
      console.error('Site flight recalculation failed:', error);
    } finally {
      state.running = false;
      siteRecalculations.delete(key);
    }
  };

  run();
}
