import {
  ensureTerrainProfile,
  isTerrainLookupPending,
  shouldRefineTerrainProfile
} from '../helpers/terrain-profile';
import getAccessibleFlight from '../helpers/get-accessible-flight';
import { getFlightGroupIds } from '../helpers/flight-sharing';
import normalizeError from '../../errors/normalize-error';
import terrainProfileService from '../../services/terrain-profile-service';


/**
 * Starts terrain profile computation/refinement without making the request
 * wait for external elevation lookups.
 * @param {object} flight - sequelize flight record
 */
function startTerrainLookup(flight) {
  Promise.resolve()
    .then(() => ensureTerrainProfile(flight))
    .catch(() => {});
}


/**
 * Replies with the full record of a single flight (including igc and igcFileName)
 * which the requesting pilot owns or may access through a group share.
 * Computes and caches the terrain profile in the background on first access.
 * @param {Object} request
 * @returns {Promise.<Object>} - the flight record or an error object
 */
function flightHandler(request) {
  const pilotId = request.auth.credentials.userId;
  const flightId = request.params.flightId;

  return getAccessibleFlight(pilotId, flightId)
    .then(flight => {
      startTerrainLookup(flight);
      const values = flight.get({ plain: true });
      delete values.shareTokenHash;
      const groupPromise = flight.visibility === 'groups'
        ? getFlightGroupIds(flight.id)
        : Promise.resolve([]);
      return groupPromise.then(groupIds => {
        values.groupIds = groupIds;
        return values;
      });
    })
    .catch(error => {
      return { error: normalizeError(error) };
    });
}


/**
 * Replies with the cached terrain profile and the progress of the background
 * refinement. Also resumes the refinement when it isn't running (e.g. after a
 * server restart), so polling the endpoint drives the process to completion.
 * @param {Object} request
 * @returns {Promise.<Object>}
 */
export function flightTerrainHandler(request) {
  const pilotId = request.auth.credentials.userId;
  const flightId = request.params.flightId;

  return getAccessibleFlight(pilotId, flightId, {
    attributes: ['id', 'pilotId', 'siteId', 'terrainProfile', 'altitudeAboveGround']
  })
    .then(flight => {
      const shouldLoadIgc = !isTerrainLookupPending(flight.id) &&
        shouldRefineTerrainProfile(flight);

      if (!shouldLoadIgc) {
        return flight;
      }

      return getAccessibleFlight(pilotId, flightId, {
        attributes: ['id', 'pilotId', 'siteId', 'igc', 'terrainProfile', 'altitudeAboveGround']
      }).then(fullFlight => {
        startTerrainLookup(fullFlight);
        return fullFlight;
      });
    })
    .then(flight => {
      const profile = flight.terrainProfile || null;
      let altitudeAboveGround = null;

      if (profile && profile.maxAgl !== null && profile.maxAgl !== undefined) {
        altitudeAboveGround = profile.maxAgl;
      } else if (flight.altitudeAboveGround !== undefined) {
        altitudeAboveGround = flight.altitudeAboveGround;
      }

      return {
        terrainProfile: profile,
        altitudeAboveGround,
        complete: Boolean(profile && profile.complete === true),
        progress: terrainProfileService.getRefinementProgress(profile)
      };
    })
    .catch(error => ({ error: normalizeError(error) }));
}


export default flightHandler;
