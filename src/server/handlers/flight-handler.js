import {
  ensureTerrainProfile,
  isTerrainLookupPending,
  shouldRefineTerrainProfile
} from '../helpers/terrain-profile';
import getAccessibleFlight from '../helpers/get-accessible-flight';
import { getFlightGroupIds } from '../helpers/flight-sharing';
import getOptionalPilotId from '../helpers/get-optional-pilot-id';
import normalizeError from '../../errors/normalize-error';
import terrainProfileService from '../../services/terrain-profile-service';
import Glider from '../../orm/models/gliders';
import Pilot from '../../orm/models/pilots';
import Site from '../../orm/models/sites';
import { normalizeTags } from '../../utils/tags';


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


function mapPublicSite(site) {
  if (!site) {
    return null;
  }
  const data = typeof site.get === 'function' ? site.get({ plain: true }) : site;
  return {
    id: data.id,
    name: data.name,
    location: data.location,
    lat: data.lat,
    lng: data.lng,
    launchAltitude: data.launchAltitude,
    launchType: data.launchType,
    remarks: data.remarks || '',
    tags: normalizeTags(data.tags),
    visibility: data.visibility || 'public'
  };
}


async function buildSharedFlightResponse(flight, { publicView }) {
  const values = flight.get({ plain: true });
  const pilotAttributes = publicView ? ['id', 'userName'] : ['id', 'userName', 'email'];
  const [site, glider, pilot] = await Promise.all([
    values.siteId ? Site.findByPk(values.siteId) : Promise.resolve(null),
    values.gliderId ? Glider.findByPk(values.gliderId, { attributes: ['id', 'name'] }) : Promise.resolve(null),
    values.pilotId
      ? Pilot.findByPk(values.pilotId, { attributes: pilotAttributes })
      : Promise.resolve(null)
  ]);
  const publicSite = mapPublicSite(site);

  delete values.shareTokenHash;
  delete values.shareSelector;
  delete values.gliderId;
  delete values.xcResults;
  delete values.see;

  values.site = publicSite;
  values.siteName = publicSite ? publicSite.name : null;
  values.gliderName = glider ? glider.name : null;

  if (publicView) {
    delete values.pilotId;
    values.visibility = 'public';
    values.groupIds = [];
    values.pilotName = pilot && pilot.userName ? pilot.userName : 'Pilot';
  } else {
    values.pilotName = pilot
      ? pilot.userName || pilot.email || 'Pilot'
      : null;
    values.groupIds = values.visibility === 'groups'
      ? await getFlightGroupIds(flight.id)
      : [];
  }
  return values;
}


/**
 * Replies with the full record of a single flight (including igc and igcFileName)
 * which the requesting pilot owns or may access through a group share. Public
 * flights are also available anonymously in a sanitized read-only shape.
 * Computes and caches the terrain profile in the background on first access.
 * @param {Object} request
 * @returns {Promise.<Object>} - the flight record or an error object
 */
function flightHandler(request) {
  const pilotId = getOptionalPilotId(request);
  const flightId = request.params.flightId;

  return getAccessibleFlight(pilotId, flightId)
    .then(flight => {
      startTerrainLookup(flight);
      if (pilotId === null) {
        return buildSharedFlightResponse(flight, { publicView: true });
      }
      const isOwner = Number(flight.pilotId) === Number(pilotId);
      if (!isOwner) {
        return buildSharedFlightResponse(flight, { publicView: false });
      }
      const values = flight.get({ plain: true });
      delete values.shareTokenHash;
      delete values.shareSelector;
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
  const pilotId = getOptionalPilotId(request);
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
