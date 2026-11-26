const DEFAULT_MAX_SAMPLES = 300;
// Pressure altitude can be offset from the terrain model by a few dozen
// meters. Calibrating the profile against the flight moves the terrain down
// so the pilot is never below ground, but ignore implausibly large offsets.
const MAX_TERRAIN_OFFSET = 150;


function resolveSamples(profile) {
  let value = profile;

  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch (e) {
      return null;
    }
  }

  return Array.isArray(value) ? value : (value && value.samples);
}


function binarySearch(samples, seconds) {
  let low = 0;
  let high = samples.length - 1;

  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (samples[middle].t <= seconds) {
      low = middle;
    } else {
      high = middle - 1;
    }
  }

  return low;
}


/**
 * Helpers for flight terrain profiles.
 *
 * A terrain profile is stored with a flight as
 * {
 *   version: 1,
 *   provider: 'opentopodata',
 *   samples: [{ t: airtimeInSeconds, e: elevationInMeters }, ...],
 *   maxAgl: number|null,
 *   maxAglTime: number|null
 * }
 * Samples are ordered by airtime and elevations are in meters above sea level.
 */
const terrainProfileService = {
  DEFAULT_MAX_SAMPLES,

  /**
   * Picks evenly distributed points along the flight track (always including
   * the first and the last point) for elevation lookups.
   * @param {Array<{airtimeInSeconds: number, altitude: number, lat: number, lng: number}>} flightPoints
   * @param {number} [maxSamples]
   * @returns {Array<object>}
   */
  getSamples(flightPoints, maxSamples = DEFAULT_MAX_SAMPLES) {
    if (!flightPoints || !flightPoints.length) {
      return [];
    }

    const count = flightPoints.length;
    const limit = Math.max(2, maxSamples);

    if (count <= limit) {
      return flightPoints.slice();
    }

    const step = (count - 1) / (limit - 1);
    const samples = [];
    let previousIndex = -1;

    for (let i = 0; i < limit; i++) {
      const index = Math.round(i * step);
      if (index !== previousIndex) {
        samples.push(flightPoints[index]);
        previousIndex = index;
      }
    }

    return samples;
  },

  /**
   * Builds a stored profile from the sampled track points and their elevations.
   * Points without a known elevation are skipped.
   * @param {Array<{airtimeInSeconds: number, altitude: number}>} samples
   * @param {Array<number|null>} elevations - Elevations in meters, one per sample.
   * @param {string} [provider]
   * @returns {object|null}
   */
  buildProfile(samples, elevations, provider) {
    if (!samples || !samples.length || !elevations) {
      return null;
    }

    const validSamples = [];
    let minimumAgl = null;

    samples.forEach((sample, index) => {
      const elevation = elevations[index];
      if (elevation === null || elevation === undefined || !Number.isFinite(elevation)) {
        return;
      }

      const agl = sample.altitude - elevation;
      minimumAgl = minimumAgl === null ? agl : Math.min(minimumAgl, agl);
      validSamples.push({ sample, elevation });
    });

    if (validSamples.length < 2) {
      return null;
    }

    // Pressure altitude and the terrain model use slightly different vertical
    // datums. Move the terrain down just enough to keep the pilot above ground.
    const offset = (minimumAgl !== null && minimumAgl < 0 && -minimumAgl <= MAX_TERRAIN_OFFSET)
      ? -minimumAgl
      : 0;

    const profileSamples = [];
    let maxAgl = null;
    let maxAglTime = null;

    validSamples.forEach(({ sample, elevation }) => {
      profileSamples.push({
        t: Math.round(sample.airtimeInSeconds),
        e: Math.round((elevation - offset) * 10) / 10
      });

      const agl = sample.altitude - (elevation - offset);
      if (maxAgl === null || agl > maxAgl) {
        maxAgl = agl;
        maxAglTime = Math.round(sample.airtimeInSeconds);
      }
    });

    return {
      version: 1,
      provider: provider || null,
      offset: Math.round(offset * 10) / 10,
      samples: profileSamples,
      maxAgl: maxAgl === null ? null : Math.round(maxAgl),
      maxAglTime
    };
  },

  /**
   * Interpolates the terrain elevation at the given flight airtime.
   * @param {object|Array|null} profile - Stored profile or its samples array.
   * @param {number} seconds
   * @returns {number|null} - elevation in meters or null when unavailable
   */
  getElevationAt(profile, seconds) {
    const samples = resolveSamples(profile);

    if (!samples || !samples.length || !Number.isFinite(seconds)) {
      return null;
    }

    if (samples.length === 1) {
      return samples[0].e;
    }

    const index = binarySearch(samples, seconds);
    const current = samples[index];
    const next = samples[index + 1];

    if (!next) {
      return current.e;
    }

    const span = next.t - current.t;
    if (span <= 0) {
      return current.e;
    }

    const ratio = Math.min(1, Math.max(0, (seconds - current.t) / span));
    return current.e + (next.e - current.e) * ratio;
  },

  /**
   * @param {object|Array|null} profile
   * @returns {boolean}
   */
  hasProfile(profile) {
    const samples = resolveSamples(profile);
    return Boolean(samples && samples.length > 1);
  },

  /**
   * @param {object|Array|null} profile
   * @param {number} altitudeMeters
   * @param {number} seconds
   * @returns {number|null} - height above ground in meters
   */
  getAglAt(profile, altitudeMeters, seconds) {
    const elevation = this.getElevationAt(profile, seconds);
    if (elevation === null || !Number.isFinite(altitudeMeters)) {
      return null;
    }
    return altitudeMeters - elevation;
  }
};


export default terrainProfileService;
