import { ensureTerrainProfile } from '../helpers/terrain-profile';
import getAccessibleFlight from '../helpers/get-accessible-flight';
import normalizeError from '../../errors/normalize-error';


/**
 * Replies with the full record of a single flight (including igc and igcFileName)
 * which the requesting pilot owns or for which there is an accepted buddy relation.
 * Computes and caches the terrain profile on first access.
 * @param {Object} request
 * @returns {Promise.<Object>} - the flight record or an error object
 */
function flightHandler(request) {
  const pilotId = request.auth.credentials.userId;
  const flightId = request.params.flightId;

  return getAccessibleFlight(pilotId, flightId)
    .then(flight => ensureTerrainProfile(flight))
    .then(flight => flight.get({ plain: true }))
    .catch(error => {
      return { error: normalizeError(error) };
    });
}


export default flightHandler;
