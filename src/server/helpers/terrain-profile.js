/* eslint-disable no-console */
import elevationService from '../../services/elevation-service';
import Flight from '../../orm/models/flights';
import igcService from '../../services/igc-service';
import terrainProfileService from '../../services/terrain-profile-service';


// In-flight computations, so opening the same flight twice doesn't run
// duplicate elevation lookups.
const pendingProfiles = new Map();

// Don't keep the flight page waiting for a slow elevation service. The lookup
// keeps running in the background and the profile is used on the next load.
const PROFILE_RESPONSE_TIMEOUT_MS = 12000;


function withTimeout(promise, milliseconds) {
  return new Promise(resolve => {
    const timer = setTimeout(() => resolve(null), milliseconds);
    promise.then(value => {
      clearTimeout(timer);
      resolve(value);
    });
  });
}


/**
 * Computes a terrain profile for an IGC track.
 * @param {string} igc - IGC file content.
 * @param {object} [options] - Elevation service options (used by tests).
 * @returns {Promise<object|null>} - stored profile or null when unavailable
 */
export function computeTerrainProfile(igc, options = {}) {
  let flightPoints;

  try {
    flightPoints = igcService.getIgcTrackDetails(igc, 'meters').flightPoints;
  } catch (error) {
    return Promise.resolve(null);
  }

  const samples = terrainProfileService.getSamples(flightPoints);
  if (samples.length < 2) {
    return Promise.resolve(null);
  }

  return elevationService
    .getElevations(samples, options)
    .then(elevations => terrainProfileService.buildProfile(
      samples,
      elevations,
      elevationService.getProviderKey(options)
    ));
}


/**
 * Makes sure a flight has a terrain profile, computing and saving it when
 * missing. Rejects only on unexpected programming errors; lookup failures
 * leave the flight without a profile and are logged.
 * @param {object} flight - sequelize flight record with igc loaded
 * @param {object} [options] - Elevation service options
 * @returns {Promise<object>} - the same flight record
 */
export function ensureTerrainProfile(flight, options = {}) {
  if (!flight || !flight.igc || flight.terrainProfile || !flight.id) {
    return Promise.resolve(flight);
  }

  if (pendingProfiles.has(flight.id)) {
    return withTimeout(pendingProfiles.get(flight.id), PROFILE_RESPONSE_TIMEOUT_MS).then(profile => {
      if (profile) {
        flight.terrainProfile = profile;
        flight.altitudeAboveGround = profile.maxAgl;
      }
      return flight;
    });
  }

  const promise = computeTerrainProfile(flight.igc, options)
    .then(profile => {
      if (!profile) {
        return null;
      }

      return Flight
        .update(
          { terrainProfile: profile, altitudeAboveGround: profile.maxAgl },
          { where: { id: flight.id }, validate: false }
        )
        .then(() => profile);
    })
    .catch(error => {
      console.error(`Unable to compute terrain profile for flight ${flight.id}:`, error.message);
      return null;
    })
    .finally(() => {
      pendingProfiles.delete(flight.id);
    });

  pendingProfiles.set(flight.id, promise);

  return withTimeout(promise, PROFILE_RESPONSE_TIMEOUT_MS).then(profile => {
    if (profile) {
      flight.terrainProfile = profile;
      flight.altitudeAboveGround = profile.maxAgl;
    }
    return flight;
  });
}
