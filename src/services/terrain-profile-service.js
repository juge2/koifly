const DEFAULT_MAX_SAMPLES = 300;
const DEFAULT_SPACING_METERS = 50;
const DEFAULT_MAX_DISTANCE_SAMPLES = 20000;
const EARTH_RADIUS_METERS = 6371000;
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


function roundTo(value, digits) {
  const multiplier = Math.pow(10, digits);
  return Math.round(value * multiplier) / multiplier;
}


function toRadians(degrees) {
  return degrees * Math.PI / 180;
}


function distanceMeters(first, second) {
  if (!first || !second) {
    return 0;
  }

  const halfLat = toRadians(second.lat - first.lat) / 2;
  const halfLng = toRadians(second.lng - first.lng) / 2;
  const value = Math.sin(halfLat) * Math.sin(halfLat) +
    Math.cos(toRadians(first.lat)) * Math.cos(toRadians(second.lat)) *
    Math.sin(halfLng) * Math.sin(halfLng);

  return 2 * EARTH_RADIUS_METERS * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}


function getTrackLength(points) {
  let length = 0;

  for (let index = 1; index < points.length; index++) {
    length += distanceMeters(points[index - 1], points[index]);
  }

  return length;
}


/**
 * Picks a track point every `spacingMeters` of ground distance. Always keeps
 * the first and the last point, and skips points that stay near the previous
 * sample (e.g. while thermalling).
 * @param {Array<object>} points
 * @param {number} spacingMeters
 * @returns {Array<object>}
 */
function selectByDistance(points, spacingMeters) {
  const samples = [ points[0] ];
  let travelled = 0;

  for (let index = 1; index < points.length; index++) {
    travelled += distanceMeters(points[index - 1], points[index]);

    if (travelled >= spacingMeters) {
      samples.push(points[index]);
      travelled = 0;
    }
  }

  const lastPoint = points[points.length - 1];
  if (samples[samples.length - 1] !== lastPoint) {
    samples.push(lastPoint);
  }

  return samples;
}


function calibrateOffset(minimumAgl) {
  return (minimumAgl !== null && minimumAgl < 0 && -minimumAgl <= MAX_TERRAIN_OFFSET)
    ? -minimumAgl
    : 0;
}


/**
 * Helpers for flight terrain profiles.
 *
 * A terrain profile is stored with a flight as
 * {
 *   version: 2,
 *   provider: 'opentopodata',
 *   offset: number,              // subtracted from the raw elevations
 *   minAgl: number|null,         // minimum AGL before offset calibration
 *   maxAglRaw: number|null,      // maximum AGL before offset calibration
 *   spacingMeters: number|null,  // achieved distance between samples
 *   targetSpacingMeters: number|null,
 *   candidateCount: number|null, // samples planned for the current refinement
 *   complete: boolean,           // refinement finished at the target spacing
 *   samples: [{ t: airtimeInSeconds, e: elevationInMeters }, ...],
 *   maxAgl: number|null,
 *   maxAglTime: number|null
 * }
 * Samples are ordered by airtime and elevations are in meters above sea level.
 */
const terrainProfileService = {
  DEFAULT_MAX_SAMPLES,
  DEFAULT_SPACING_METERS,
  DEFAULT_MAX_DISTANCE_SAMPLES,

  /**
   * Picks evenly distributed points along the flight track by point count.
   * Used as a fallback when coordinates are not available.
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
   * Picks track points evenly spread by ground distance, so tight circles get
   * few samples while long glides keep a regular coverage.
   * When the sample cap is reached the spacing grows to keep full coverage.
   * @param {Array<object>} points - track points with lat/lng
   * @param {number} [spacingMeters]
   * @param {number} [maxSamples]
   * @returns {{samples: Array<object>, spacingMeters: number, trackLengthMeters: number}}
   */
  sampleTrackByDistance(points, spacingMeters = DEFAULT_SPACING_METERS, maxSamples = DEFAULT_MAX_DISTANCE_SAMPLES) {
    if (!points || !points.length) {
      return { samples: [], spacingMeters: 0, trackLengthMeters: 0 };
    }

    const trackLengthMeters = getTrackLength(points);
    const requestedSpacing = Math.max(1, spacingMeters || DEFAULT_SPACING_METERS);
    const limit = Math.max(2, maxSamples || DEFAULT_MAX_DISTANCE_SAMPLES);
    let samples = selectByDistance(points, requestedSpacing);

    if (samples.length > limit) {
      const cappedSpacing = Math.max(requestedSpacing, trackLengthMeters / (limit - 1));
      samples = selectByDistance(points, cappedSpacing);
    }

    const achievedSpacing = samples.length > 1
      ? trackLengthMeters / (samples.length - 1)
      : requestedSpacing;

    return {
      samples,
      spacingMeters: roundTo(achievedSpacing, 1),
      trackLengthMeters: Math.round(trackLengthMeters)
    };
  },

  /**
   * Builds a stored profile from the sampled track points and their elevations.
   * Points without a known elevation are skipped.
   * @param {Array<{airtimeInSeconds: number, altitude: number}>} samples
   * @param {Array<number|null>} elevations - Elevations in meters, one per sample.
   * @param {string} [provider]
   * @param {object} [options]
   * @param {number} [options.spacingMeters]
   * @param {number} [options.targetSpacingMeters]
   * @param {number} [options.candidateCount]
   * @param {boolean} [options.complete]
   * @returns {object|null}
   */
  buildProfile(samples, elevations, provider, options = {}) {
    if (!samples || !samples.length || !elevations) {
      return null;
    }

    const validSamples = [];
    let minimumAgl = null;
    let maxAglRaw = null;
    let maxAglRawTime = null;

    samples.forEach((sample, index) => {
      const elevation = elevations[index];
      if (elevation === null || elevation === undefined || !Number.isFinite(elevation)) {
        return;
      }

      const agl = sample.altitude - elevation;
      minimumAgl = minimumAgl === null ? agl : Math.min(minimumAgl, agl);
      if (maxAglRaw === null || agl > maxAglRaw) {
        maxAglRaw = agl;
        maxAglRawTime = Math.round(sample.airtimeInSeconds);
      }
      validSamples.push({ sample, elevation });
    });

    if (validSamples.length < 2) {
      return null;
    }

    const offset = calibrateOffset(minimumAgl);

    const profileSamples = validSamples.map(({ sample, elevation }) => ({
      t: Math.round(sample.airtimeInSeconds),
      e: roundTo(elevation - offset, 1)
    }));

    return {
      version: 2,
      provider: provider || null,
      offset: roundTo(offset, 1),
      minAgl: minimumAgl === null ? null : roundTo(minimumAgl, 1),
      maxAglRaw: maxAglRaw === null ? null : roundTo(maxAglRaw, 1),
      spacingMeters: options.spacingMeters !== undefined ? options.spacingMeters : null,
      targetSpacingMeters: options.targetSpacingMeters !== undefined ? options.targetSpacingMeters : null,
      candidateCount: options.candidateCount !== undefined ? options.candidateCount : null,
      complete: options.complete === true,
      samples: profileSamples,
      maxAgl: maxAglRaw === null ? null : Math.round(maxAglRaw + offset),
      maxAglTime: maxAglRawTime
    };
  },

  /**
   * Adds newly loaded elevations to an existing profile. Lets the background
   * refinement save checkpoints without re-querying earlier samples.
   * Existing elevations are reconstructed from the stored offset so the
   * calibration can move to a new offset when a lower terrain point is found.
   * @param {object} profile
   * @param {Array<{airtimeInSeconds: number, altitude: number}>} samples
   * @param {Array<number|null>} elevations
   * @param {object} [options]
   * @param {boolean} [options.complete]
   * @param {number} [options.spacingMeters]
   * @param {number} [options.targetSpacingMeters]
   * @param {number} [options.candidateCount]
   * @returns {object|null}
   */
  mergeProfile(profile, samples, elevations, options = {}) {
    if (!profile || !samples || !samples.length || !elevations) {
      return null;
    }

    const existing = resolveSamples(profile) || [];
    const previousOffset = Number.isFinite(profile.offset) ? profile.offset : 0;
    let minimumAgl = null;
    let maxAglRaw = null;
    let maxAglTime = (profile.maxAglTime !== undefined) ? profile.maxAglTime : null;

    if (profile.minAgl !== undefined && profile.minAgl !== null) {
      minimumAgl = profile.minAgl;
    } else if (previousOffset > 0) {
      minimumAgl = -previousOffset;
    }

    if (profile.maxAglRaw !== undefined && profile.maxAglRaw !== null) {
      maxAglRaw = profile.maxAglRaw;
    } else if (profile.maxAgl !== undefined && profile.maxAgl !== null) {
      maxAglRaw = profile.maxAgl - previousOffset;
    }

    // Raw elevation keyed by airtime, so rounding of the stored samples doesn't
    // accumulate and duplicate points are not queried twice.
    const rawByTime = new Map();
    existing.forEach(sample => rawByTime.set(sample.t, sample.e + previousOffset));
    let addedCount = 0;

    samples.forEach((sample, index) => {
      const elevation = elevations[index];
      if (elevation === null || elevation === undefined || !Number.isFinite(elevation)) {
        return;
      }

      const time = Math.round(sample.airtimeInSeconds);
      if (!rawByTime.has(time)) {
        addedCount++;
      }

      const agl = sample.altitude - elevation;
      minimumAgl = minimumAgl === null ? agl : Math.min(minimumAgl, agl);
      if (maxAglRaw === null || agl > maxAglRaw) {
        maxAglRaw = agl;
        maxAglTime = time;
      }
      rawByTime.set(time, elevation);
    });

    if (rawByTime.size < 2 || addedCount === 0) {
      return null;
    }

    const offset = calibrateOffset(minimumAgl);
    const mergedSamples = Array.from(rawByTime.entries())
      .sort((first, second) => first[0] - second[0])
      .map(([time, elevation]) => ({ t: time, e: roundTo(elevation - offset, 1) }));

    return {
      version: 2,
      provider: profile.provider || null,
      offset: roundTo(offset, 1),
      minAgl: minimumAgl === null ? null : roundTo(minimumAgl, 1),
      maxAglRaw: maxAglRaw === null ? null : roundTo(maxAglRaw, 1),
      spacingMeters: options.spacingMeters !== undefined ? options.spacingMeters : (profile.spacingMeters || null),
      targetSpacingMeters: options.targetSpacingMeters !== undefined
        ? options.targetSpacingMeters
        : (profile.targetSpacingMeters || null),
      candidateCount: options.candidateCount !== undefined
        ? options.candidateCount
        : (profile.candidateCount || null),
      complete: options.complete === true,
      samples: mergedSamples,
      maxAgl: maxAglRaw === null ? null : Math.round(maxAglRaw + offset),
      maxAglTime
    };
  },

  /**
   * @param {object|Array|null} profile
   * @returns {Array<{t: number, e: number}>|null}
   */
  getStoredSamples(profile) {
    return resolveSamples(profile);
  },

  /**
   * Whether the profile should be (re)computed. Profiles from before the
   * distance based refinement are treated as incomplete.
   * @param {object|null} profile
   * @param {object} [options]
   * @param {number} [options.targetSpacingMeters]
   * @returns {boolean}
   */
  needsRefinement(profile, options = {}) {
    const samples = resolveSamples(profile);
    if (!samples || samples.length < 2) {
      return true;
    }
    if (profile.complete !== true) {
      return true;
    }

    const target = options.targetSpacingMeters;
    const storedTarget = profile.targetSpacingMeters;
    return Number.isFinite(target) && Number.isFinite(storedTarget) && storedTarget > target;
  },

  /**
   * Approximate progress of the background refinement in percent.
   * @param {object|null} profile
   * @returns {number|null}
   */
  getRefinementProgress(profile) {
    if (!profile) {
      return null;
    }
    if (profile.complete === true) {
      return 100;
    }

    const samples = resolveSamples(profile);
    const candidateCount = profile.candidateCount;
    if (!samples || !Number.isFinite(candidateCount) || candidateCount < 2) {
      return null;
    }

    return Math.max(0, Math.min(99, Math.round((samples.length / candidateCount) * 100)));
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
