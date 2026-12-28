import getAccessibleFlight from '../helpers/get-accessible-flight';
import getOptionalPilotId from '../helpers/get-optional-pilot-id';
import { getXcScoringQueue, scheduleFlightXcScoring } from '../helpers/xc-scoring-queue';
import normalizeError from '../../errors/normalize-error';
import Site from '../../orm/models/sites';


function getSiteLaunchType(siteId) {
  if (!siteId) {
    return Promise.resolve('foot');
  }

  return Site
    .findByPk(siteId, { attributes: [ 'launchType' ] })
    .then(site => (site && site.launchType) ? site.launchType : 'foot');
}


/**
 * Replies with stored XC scores and optimized routes. When the flight has an
 * IGC but no stored scores yet, queues background scoring instead of blocking
 * the request on the XC solver.
 * @param {Object} request
 * @returns {Promise.<Object>} - profile scores or an error object
 */
function flightXcHandler(request) {
  const pilotId = getOptionalPilotId(request);
  const flightId = request.params.flightId;

  return getAccessibleFlight(pilotId, flightId, {
    attributes: ['id', 'pilotId', 'siteId', 'igc', 'xcResults']
  })
    .then(flight => {
      if (flight.xcResults) {
        try {
          return {
            profiles: JSON.parse(flight.xcResults),
            calculating: false
          };
        } catch (error) {
          // Fall through to reschedule scoring if the stored JSON is invalid.
        }
      }

      if (!flight.igc) {
        return {
          profiles: null,
          calculating: false
        };
      }

      return getSiteLaunchType(flight.siteId).then(launchType => {
        const queue = getXcScoringQueue();
        if (!queue.isActive(flight.id)) {
          scheduleFlightXcScoring({
            flightId: flight.id,
            pilotId: flight.pilotId || pilotId,
            igc: flight.igc,
            launchType
          });
        }
        return {
          profiles: null,
          calculating: true
        };
      });
    })
    .catch(error => {
      return { error: normalizeError(error) };
    });
}


export default flightXcHandler;
