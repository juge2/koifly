import IGCParser from 'igc-parser';
import { solver } from 'igc-xc-score';
import igcService from './igc-service';
import profiles from './xc-scoring-profiles';


// The solver is a generator: each cycle gets this much time, then yields the
// best result found so far. We keep asking for better results until the
// profile or the whole request runs out of time.
const CYCLE_TIME_MS = 1000;
const PROFILE_TIME_LIMIT_MS = 3000;
const TOTAL_TIME_LIMIT_MS = 9000;
const MAX_CACHE_ENTRIES = 50;

const cache = new Map();


function hashString(value) {
  let hash = 5381;
  for (let i = 0; i < value.length; i++) {
    hash = ((hash << 5) + hash + value.charCodeAt(i)) | 0;
  }
  return hash;
}


/**
 * Returns the first track index that may be used for XC scoring. For winch
 * launches this is the tow release point, so the tow itself is not scored.
 * @param {string} igc - raw IGC file content
 * @param {string} launchType - 'winch' or 'foot'
 * @returns {number}
 */
function getStartIndex(igc, launchType) {
  if (launchType !== 'winch') {
    return 0;
  }

  try {
    const { flightPoints } = igcService.getIgcTrackDetails(igc, 'meters');
    return igcService.findTowReleaseIndex(flightPoints) || 0;
  } catch (error) {
    return 0;
  }
}


/**
 * Builds a map from igc-xc-score's filtered fix indexes to the original IGC
 * fix indexes. This keeps route points aligned with the track shown in the app
 * when invalid fixes are filtered or the track is trimmed after a tow.
 * @param {object[]} fixes
 * @param {number} startIndex
 * @returns {number[]}
 */
function buildFilteredIndexMap(fixes, startIndex) {
  const indexMap = [];
  let previousTimestamp = null;

  for (let i = startIndex; i < fixes.length; i++) {
    const fix = fixes[i];
    if (!fix.valid) {
      continue;
    }
    if (previousTimestamp !== null && previousTimestamp === fix.timestamp) {
      continue;
    }

    indexMap.push(i);
    previousTimestamp = fix.timestamp;
  }

  return indexMap;
}


function getClosureLimitMeters(rule, distanceKm) {
  let limitKm = 0;

  if (rule.closingDistanceFixed) {
    limitKm = Math.max(limitKm, rule.closingDistanceFixed);
  }
  if (rule.closingDistanceFree) {
    limitKm = Math.max(limitKm, rule.closingDistanceFree);
  }
  if (rule.closingDistanceRelative) {
    limitKm = Math.max(limitKm, rule.closingDistanceRelative * distanceKm);
  }

  return limitKm * 1000;
}


function makeRoutePoint(point, role, label, indexMap) {
  if (!point) {
    return null;
  }

  const mappedIndex = (indexMap && typeof point.r === 'number' && indexMap[point.r] !== undefined)
    ? indexMap[point.r]
    : point.r;

  return {
    index: typeof mappedIndex === 'number' ? mappedIndex : null,
    role,
    label,
    lat: point.y,
    lng: point.x
  };
}


/**
 * Builds the optimized route in flight order: start, up to three turnpoints,
 * and finish. For triangles start and finish are the closing points, so the
 * gap between them is the closure that the map can draw separately.
 * @param {object} scoreInfo
 * @param {number[]} indexMap
 * @returns {object[]}
 */
function getRoute(scoreInfo, indexMap) {
  const closing = scoreInfo.cp;
  const endPoints = scoreInfo.ep;
  const start = closing ? closing.in : endPoints && endPoints.start;
  const finish = closing ? closing.out : endPoints && endPoints.finish;
  const route = [];

  const startPoint = makeRoutePoint(start, 'start', 'Start', indexMap);
  if (startPoint) {
    route.push(startPoint);
  }

  (scoreInfo.tp || []).forEach((point, index) => {
    const turnpoint = makeRoutePoint(point, 'turnpoint', `TP${index + 1}`, indexMap);
    if (turnpoint) {
      route.push(turnpoint);
    }
  });

  const finishPoint = makeRoutePoint(finish, 'finish', 'Finish', indexMap);
  if (finishPoint) {
    route.push(finishPoint);
  }

  return route;
}


function getLegs(scoreInfo) {
  return (scoreInfo.legs || []).map(leg => ({
    name: leg.name,
    distanceMeters: Math.round(leg.d * 1000)
  }));
}


function runProfile(flight, profile, deadline, indexMap) {
  const startedAt = Date.now();
  const iterator = solver(flight, profile.rules, {
    maxcycle: CYCLE_TIME_MS,
    trim: false
  });

  let result = null;
  let finished = false;

  while (!finished && Date.now() < deadline) {
    const next = iterator.next();
    if (next.done) {
      finished = true;
      if (next.value) {
        result = next.value;
      }
      break;
    }

    if (next.value) {
      result = next.value;
    }

    if (result && result.optimal) {
      break;
    }

    if (Date.now() - startedAt >= PROFILE_TIME_LIMIT_MS) {
      break;
    }
  }

  const elapsedMs = Date.now() - startedAt;

  if (!result || !result.scoreInfo) {
    return {
      id: profile.id,
      name: profile.name,
      score: 0,
      distanceMeters: 0,
      penaltyMeters: 0,
      scoringDistanceMeters: 0,
      category: null,
      categoryName: null,
      multiplier: null,
      closureMeters: 0,
      closureRatio: 0,
      closureLimitMeters: 0,
      legs: [],
      route: [],
      optimal: false,
      timeMs: elapsedMs,
      warnings: [ 'Could not find an XC route for this flight.' ]
    };
  }

  const scoreInfo = result.scoreInfo;
  const rule = result.opt.scoring;
  const distanceKm = scoreInfo.distance || 0;
  const penaltyKm = scoreInfo.penalty || 0;
  const closureMeters = scoreInfo.cp && typeof scoreInfo.cp.d === 'number'
    ? Math.round(scoreInfo.cp.d * 1000)
    : 0;
  const closureRatio = scoreInfo.cp && distanceKm
    ? scoreInfo.cp.d / distanceKm
    : 0;
  const warnings = [];

  if (!result.optimal) {
    warnings.push('Time limit reached, the result may not be optimal.');
  }
  if (profile.minimumScore && result.score < profile.minimumScore) {
    warnings.push(`Not a qualifying ${profile.name} flight (below ${profile.minimumScore} points).`);
  }

  return {
    id: profile.id,
    name: profile.name,
    score: result.score,
    distanceMeters: Math.round(distanceKm * 1000),
    penaltyMeters: Math.round(penaltyKm * 1000),
    scoringDistanceMeters: Math.round((distanceKm - penaltyKm) * 1000),
    category: rule.code,
    categoryName: rule.name,
    multiplier: rule.multiplier,
    closureMeters,
    closureRatio,
    closureLimitMeters: Math.round(getClosureLimitMeters(rule, distanceKm)),
    legs: getLegs(scoreInfo),
    route: getRoute(scoreInfo, indexMap),
    optimal: !!result.optimal,
    timeMs: elapsedMs,
    warnings
  };
}


/**
 * Calculates XC scores for all supported profiles.
 * @param {string} igc - raw IGC file content
 * @param {object} [options]
 * @param {number} [options.startIndex] - first fix to score, e.g. after a tow release
 * @returns {object[]} - scores, one per profile
 */
function calculateScores(igc, { startIndex = 0 } = {}) {
  const flight = IGCParser.parse(igc, { lenient: true });
  const fixes = flight.fixes;
  const scoringFlight = startIndex > 0
    ? Object.assign({}, flight, { fixes: fixes.slice(startIndex) })
    : flight;
  const indexMap = buildFilteredIndexMap(fixes, startIndex);
  const startedAt = Date.now();
  const deadline = startedAt + TOTAL_TIME_LIMIT_MS;

  return profiles.map(profile => {
    if (Date.now() >= deadline) {
      return {
        id: profile.id,
        name: profile.name,
        score: 0,
        distanceMeters: 0,
        penaltyMeters: 0,
        scoringDistanceMeters: 0,
        category: null,
        categoryName: null,
        multiplier: null,
        closureMeters: 0,
        closureRatio: 0,
        closureLimitMeters: 0,
        legs: [],
        route: [],
        optimal: false,
        timeMs: 0,
        warnings: [ 'Time limit reached before this profile was scored.' ]
      };
    }

    return runProfile(scoringFlight, profile, deadline, indexMap);
  });
}


/**
 * Returns cached XC scores for a flight, calculating them on first request.
 * @param {number|string} flightId
 * @param {string} igc - raw IGC file content
 * @param {object} [options]
 * @param {string} [options.launchType] - 'winch' or 'foot'
 * @returns {object[]} - scores, one per profile
 */
function getFlightScores(flightId, igc, { launchType = 'foot' } = {}) {
  const startIndex = getStartIndex(igc, launchType);
  const cacheKey = `${flightId}:${startIndex}:${igc ? igc.length : 0}:${igc ? hashString(igc) : 0}`;

  if (cache.has(cacheKey)) {
    return cache.get(cacheKey);
  }

  const result = calculateScores(igc, { startIndex });

  cache.set(cacheKey, result);
  if (cache.size > MAX_CACHE_ENTRIES) {
    cache.delete(cache.keys().next().value);
  }

  return result;
}


/**
 * Converts profile results into the flat values stored on the flight record.
 * @param {object[]} profiles
 * @returns {object} - flight XC columns
 */
function getStoredMetrics(profileResults) {
  const byId = (profileResults || []).reduce((result, profile) => {
    result[profile.id] = profile;
    return result;
  }, {});

  const getScore = profile => (profile && profile.score !== null && profile.score !== undefined)
    ? profile.score
    : null;
  const xcontest = byId.xcontest;

  return {
    xcDistance: (xcontest && xcontest.distanceMeters !== null && xcontest.distanceMeters !== undefined)
      ? xcontest.distanceMeters
      : null,
    xcCategory: (xcontest && xcontest.categoryName) ? xcontest.categoryName : null,
    xcScoreXcontest: getScore(byId.xcontest),
    xcScoreDhvxc: getScore(byId.dhvxc),
    xcScoreOlcphg: getScore(byId.olcphg),
    xcScoreFfvl: getScore(byId.ffvl),
    xcResults: JSON.stringify(profileResults || [])
  };
}


/**
 * Calculates XC scores and returns the values stored on the flight record.
 * @param {string} igc - raw IGC file content
 * @param {object} [options]
 * @param {string} [options.launchType] - 'winch' or 'foot'
 * @returns {object} - flight XC columns
 */
function getMetricsForIgc(igc, { launchType = 'foot' } = {}) {
  const startIndex = getStartIndex(igc, launchType);
  return getStoredMetrics(calculateScores(igc, { startIndex }));
}


export default {
  calculateScores,
  getFlightScores,
  getMetricsForIgc,
  getStoredMetrics
};
