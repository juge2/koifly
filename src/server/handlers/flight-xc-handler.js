import getAccessibleFlight from '../helpers/get-accessible-flight';
import normalizeError from '../../errors/normalize-error';
import Site from '../../orm/models/sites';
import xcScoringService from '../../services/xc-scoring-service';


/**
 * Replies with XC scores and optimized routes calculated from the flight's IGC.
 * @param {Object} request
 * @returns {Promise.<Object>} - profile scores or an error object
 */
function flightXcHandler(request) {
  const pilotId = request.auth.credentials.userId;
  const flightId = request.params.flightId;

  return getAccessibleFlight(pilotId, flightId, {
    attributes: ['id', 'pilotId', 'siteId', 'igc', 'xcResults']
  })
    .then(flight => {
      if (flight.xcResults) {
        try {
          return { profiles: JSON.parse(flight.xcResults) };
        } catch (error) {
          // Fall back to a live calculation if the stored JSON is invalid.
        }
      }

      const sitePromise = flight.siteId
        ? Site.findByPk(flight.siteId, { attributes: [ 'launchType' ] })
        : Promise.resolve(null);

      return sitePromise.then(site => {
        return {
          profiles: xcScoringService.getFlightScores(flight.id, flight.igc, {
            launchType: (site && site.launchType) ? site.launchType : 'foot'
          })
        };
      });
    })
    .catch(error => {
      return { error: normalizeError(error) };
    });
}


export default flightXcHandler;
