import Sequelize from 'sequelize';
import Flight from '../../orm/models/flights';
import Site from '../../orm/models/sites';
import getFlightMetrics from './get-flight-metrics';

const { Op } = Sequelize;


/**
 * Recalculates metrics for all personal winch-launch flights with IGC files.
 * Only winch flights depend on the tow climb exclusion setting.
 * Flights which IGC can't be parsed keep their current metrics.
 * @param {object} pilot – Sequelize pilot instance.
 * @return {Promise}
 */
export default function recalculatePilotMetrics(pilot) {
  return Site
    .findAll({
      where: { launchType: 'winch' },
      attributes: [ 'id' ]
    })
    .then(winchSites => {
      const winchSiteIds = winchSites.map(site => site.id);

      if (!winchSiteIds.length) {
        return [];
      }

      return Flight.findAll({
        where: {
          pilotId: pilot.id,
          siteId: { [Op.in]: winchSiteIds },
          igc: { [Op.ne]: null }
        },
        attributes: ['id', 'siteId', 'igc']
      });
    })
    .then(flights => {
      const updates = flights.reduce((promises, flight) => {
        try {
          const metrics = getFlightMetrics(flight.igc, {
            altitudeUnit: pilot.altitudeUnit,
            launchType: 'winch',
            excludeTowClimb: pilot.excludeTowClimb
          });
          promises.push(flight.update(metrics, { validate: false }));
        } catch (error) {
          // Keep existing metrics if the IGC file can't be parsed.
        }
        return promises;
      }, []);

      return Promise.all(updates);
    });
}
