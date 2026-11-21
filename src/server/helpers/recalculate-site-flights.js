import Sequelize from 'sequelize';
import Flight from '../../orm/models/flights';
import Pilot from '../../orm/models/pilots';
import Site from '../../orm/models/sites';
import getFlightMetrics from './get-flight-metrics';
import xcScoringService from '../../services/xc-scoring-service';

const { Op } = Sequelize;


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
