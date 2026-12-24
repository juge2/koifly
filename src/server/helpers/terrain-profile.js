/* eslint-disable no-console */
import elevationService from '../../services/elevation-service';
import Flight from '../../orm/models/flights';
import frontendAssets from '../../frontend-assets';
import igcService from '../../services/igc-service';
import terrainProfileService from '../../services/terrain-profile-service';


// Coarse first pass so the flight page has a terrain profile quickly.
const COARSE_MAX_SAMPLES = 300;
// One elevation request per chunk, so rate limits and checkpoints stay aligned.
const REFINEMENT_CHUNK_SIZE = 100;

// In-flight computations, so opening the same flight twice doesn't run
// duplicate elevation lookups.
const pendingProfiles = new Map();
const pendingRefinements = new Map();

// Don't keep the flight page waiting for a slow elevation service. The lookup
// keeps running in the background and the profile is used on the next load.
const PROFILE_RESPONSE_TIMEOUT_MS = 12000;

const DEFAULT_SAMPLE_SPACING_METERS = 50;
const DEFAULT_MAX_SAMPLES = 20000;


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
 * Target spacing and sample cap from the app configuration.
 * @returns {{spacingMeters: number, maxSamples: number}}
 */
function getRefinementConfig() {
  const spacing = Number(frontendAssets.terrainSampleSpacingMeters);
  const maxSamples = Number(frontendAssets.terrainMaxSamples);

  return {
    spacingMeters: Number.isFinite(spacing) && spacing > 0 ? spacing : DEFAULT_SAMPLE_SPACING_METERS,
    maxSamples: Number.isFinite(maxSamples) && maxSamples > 0 ? maxSamples : DEFAULT_MAX_SAMPLES
  };
}


function getFlightPoints(igc) {
  try {
    return igcService.getIgcTrackDetails(igc, 'meters').flightPoints;
  } catch (error) {
    return null;
  }
}


function saveProfile(flightId, profile) {
  return Flight.update(
    {
      terrainProfile: profile,
      altitudeAboveGround: profile ? profile.maxAgl : null
    },
    { where: { id: flightId }, validate: false }
  );
}


function applyProfileToFlight(flight, profile) {
  flight.terrainProfile = profile || null;
  flight.altitudeAboveGround = profile && profile.maxAgl !== undefined ? profile.maxAgl : null;
  return flight;
}


/**
 * Computes a coarse terrain profile for an IGC track.
 * @param {string} igc - IGC file content.
 * @param {object} [options] - Elevation service options (used by tests).
 * @returns {Promise<object|null>} - stored profile or null when unavailable
 */
export function computeTerrainProfile(igc, options = {}) {
  const flightPoints = getFlightPoints(igc);
  if (!flightPoints || flightPoints.length < 2) {
    return Promise.resolve(null);
  }

  const config = getRefinementConfig();
  const plan = terrainProfileService.sampleTrackByDistance(
    flightPoints,
    config.spacingMeters,
    COARSE_MAX_SAMPLES
  );
  if (plan.samples.length < 2) {
    return Promise.resolve(null);
  }

  return elevationService
    .getElevations(plan.samples, options)
    .then(elevations => terrainProfileService.buildProfile(
      plan.samples,
      elevations,
      elevationService.getProviderKey(options),
      {
        spacingMeters: plan.spacingMeters,
        targetSpacingMeters: config.spacingMeters,
        complete: false
      }
    ));
}


/**
 * Loads elevations for refinement candidates in chunks and saves a checkpoint
 * after every chunk, so the page can show the progress.
 * @param {object} profile - Current stored profile
 * @param {Array<object>} candidates - Track points still missing an elevation
 * @param {function} getElevations - Loads elevations for a list of track points
 * @param {function} onCheckpoint - Called with the merged profile after each chunk
 * @returns {Promise<object>} - merged profile
 */
export async function loadElevationsInChunks(profile, candidates, getElevations, onCheckpoint) {
  let current = profile;

  for (let start = 0; start < candidates.length; start += REFINEMENT_CHUNK_SIZE) {
    const chunk = candidates.slice(start, start + REFINEMENT_CHUNK_SIZE);
    const elevations = await getElevations(chunk);
    const merged = terrainProfileService.mergeProfile(
      current,
      chunk,
      elevations,
      { complete: false }
    );

    if (merged) {
      current = merged;
      await onCheckpoint(current);
    }
  }

  return current;
}


/**
 * Refines the stored profile up to the configured spacing, saving a checkpoint
 * after every chunk. Safe to resume: candidates already stored are skipped.
 * @param {object} flight - sequelize flight record with igc loaded
 * @param {object} [options] - Elevation service options
 * @returns {Promise}
 */
async function runRefinement(flight, options = {}) {
  const config = getRefinementConfig();
  const flightPoints = getFlightPoints(flight.igc);
  if (!flightPoints || flightPoints.length < 2) {
    return;
  }

  const plan = terrainProfileService.sampleTrackByDistance(
    flightPoints,
    config.spacingMeters,
    config.maxSamples
  );
  if (plan.samples.length < 2) {
    return;
  }

  // Reload in case another request saved a checkpoint in the meantime.
  const record = await Flight.findOne({
    where: { id: flight.id },
    attributes: ['id', 'terrainProfile']
  });
  let profile = (record && record.terrainProfile) || flight.terrainProfile;
  if (!profile) {
    return;
  }

  const storedTimes = new Set(
    (terrainProfileService.getStoredSamples(profile) || []).map(sample => sample.t)
  );
  const candidates = plan.samples.filter(sample => (
    !storedTimes.has(Math.round(sample.airtimeInSeconds))
  ));

  profile = Object.assign({}, profile, {
    spacingMeters: plan.spacingMeters,
    targetSpacingMeters: config.spacingMeters,
    candidateCount: plan.samples.length,
    complete: candidates.length === 0
  });

  if (candidates.length) {
    await saveProfile(flight.id, profile);
    profile = await loadElevationsInChunks(
      profile,
      candidates,
      chunk => elevationService.getElevations(chunk, options),
      checkpoint => saveProfile(flight.id, checkpoint)
    );
  }

  profile = Object.assign({}, profile, { complete: true });
  await saveProfile(flight.id, profile);
  applyProfileToFlight(flight, profile);
}


/**
 * Starts the background refinement unless it is already running.
 * @param {object} flight
 * @param {object} [options]
 * @returns {Promise}
 */
function startRefinement(flight, options = {}) {
  if (pendingRefinements.has(flight.id)) {
    return pendingRefinements.get(flight.id);
  }

  const promise = runRefinement(flight, options)
    .catch(error => {
      console.error(`Unable to refine terrain profile for flight ${flight.id}:`, error.message);
    })
    .finally(() => {
      pendingRefinements.delete(flight.id);
    });

  pendingRefinements.set(flight.id, promise);
  return promise;
}


function startCoarseProfile(flight, options) {
  if (pendingProfiles.has(flight.id)) {
    return withTimeout(pendingProfiles.get(flight.id), PROFILE_RESPONSE_TIMEOUT_MS).then(profile => {
      if (profile) {
        applyProfileToFlight(flight, profile);
      }
      return flight;
    });
  }

  const promise = computeTerrainProfile(flight.igc, options)
    .then(profile => {
      if (!profile) {
        return null;
      }

      return saveProfile(flight.id, profile).then(() => profile);
    })
    .catch(error => {
      console.error(`Unable to compute terrain profile for flight ${flight.id}:`, error.message);
      return null;
    })
    .then(profile => {
      if (profile) {
        // Keep improving the resolution in the background.
        startRefinement(flight, options);
      }
      return profile;
    })
    .finally(() => {
      pendingProfiles.delete(flight.id);
    });

  pendingProfiles.set(flight.id, promise);

  return withTimeout(promise, PROFILE_RESPONSE_TIMEOUT_MS).then(profile => {
    if (profile) {
      applyProfileToFlight(flight, profile);
    }
    return flight;
  });
}


/**
 * @param {number} flightId
 * @returns {boolean} - whether a coarse profile or refinement is running
 */
export function isTerrainLookupPending(flightId) {
  return pendingProfiles.has(flightId) || pendingRefinements.has(flightId);
}


/**
 * @param {object} flight
 * @returns {boolean} - whether the stored profile is missing/too coarse
 */
export function shouldRefineTerrainProfile(flight) {
  if (!flight || !flight.terrainProfile) {
    return true;
  }
  const config = getRefinementConfig();
  return terrainProfileService.needsRefinement(flight.terrainProfile, config);
}


/**
 * Makes sure a flight has a terrain profile and starts the background
 * refinement when the profile is missing, incomplete or too coarse for the
 * current configuration. Rejects only on unexpected programming errors;
 * lookup failures leave the flight without a profile and are logged.
 * @param {object} flight - sequelize flight record with igc loaded
 * @param {object} [options] - Elevation service options
 * @returns {Promise<object>} - the same flight record
 */
export function ensureTerrainProfile(flight, options = {}) {
  if (!flight || !flight.igc || !flight.id) {
    return Promise.resolve(flight);
  }

  if (!flight.terrainProfile) {
    return startCoarseProfile(flight, options);
  }

  const config = getRefinementConfig();
  if (terrainProfileService.needsRefinement(flight.terrainProfile, config)) {
    startRefinement(flight, options);
  }

  return Promise.resolve(flight);
}
