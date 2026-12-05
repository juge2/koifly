import axios from 'axios';
import elevationService from '../../services/elevation-service';


const PARAGLIDING_EARTH_URL = 'http://www.paragliding.earth/api/geojson/getAroundLatLngSites.php';
const OVERPASS_ENDPOINTS = [
  { url: 'https://overpass-api.de/api/interpreter', timeout: 7000 },
  {
    url: 'https://api.overpass-turbo.eu/interpreter',
    timeout: 6000,
    headers: {
      Referer: 'https://overpass-turbo.eu/',
      Origin: 'https://overpass-turbo.eu'
    }
  },
  { url: 'https://overpass.kumi.systems/api/interpreter', timeout: 4000 },
  { url: 'https://overpass.openstreetmap.fr/api/interpreter', timeout: 6000 }
];
const OVERPASS_USER_AGENT = 'Koifly/1.0 (+https://www.koifly.com; site proposals)';
const PARAGLIDING_EARTH_TIMEOUT = 3000;
const MAX_RESULTS = 5;
const MIN_RADIUS_METERS = 100;
const MAX_RADIUS_METERS = 50000;
const METERS_PER_MILE = 1609.344;

const PROVIDERS = {
  paraglidingEarth: 'ParaglidingEarth',
  overpass: 'OpenStreetMap Overpass'
};


function getDistanceMeters(lat1, lng1, lat2, lng2) {
  const radlat1 = Math.PI * lat1 / 180;
  const radlat2 = Math.PI * lat2 / 180;
  const theta = lng1 - lng2;
  const radtheta = Math.PI * theta / 180;

  let acosDist = Math.sin(radlat1) * Math.sin(radlat2) +
    Math.cos(radlat1) * Math.cos(radlat2) * Math.cos(radtheta);
  acosDist = Math.min(1, Math.max(-1, acosDist));

  return Math.acos(acosDist) * 6371000;
}


function getRadiusMeters(dist, distUnit) {
  const parsed = parseFloat(dist);
  const distance = Number.isFinite(parsed) ? parsed : 2;
  const unitFactor = distUnit === 'mi' ? METERS_PER_MILE : 1000;

  return Math.max(
    MIN_RADIUS_METERS,
    Math.min(MAX_RADIUS_METERS, distance * unitFactor)
  );
}


function getDistanceKm(dist, distUnit) {
  return getRadiusMeters(dist, distUnit) / 1000;
}


/**
 * Builds an Overpass query for free-flight sites around a point.
 * @param {number} lat
 * @param {number} lng
 * @param {number} radiusMeters
 * @returns {string}
 */
export function buildOverpassQuery(lat, lng, radiusMeters) {
  const around = `(around:${Math.round(radiusMeters)},${lat},${lng})`;
  const elementTypes = ['node', 'way', 'relation'];
  const selectors = [
    '["sport"="free_flying"]',
    '["sport"="paragliding"]',
    '["free_flying:site"="takeoff"]'
  ];

  const parts = [];
  elementTypes.forEach(elementType => {
    selectors.forEach(selector => {
      parts.push(`${elementType}${around}${selector};`);
    });
  });

  return `[out:json][timeout:8];(${parts.join('')});out center tags;`;
}


function getElementCoordinates(element) {
  if (Number.isFinite(element.lat) && Number.isFinite(element.lon)) {
    return { lat: element.lat, lng: element.lon };
  }
  if (element.center && Number.isFinite(element.center.lat) && Number.isFinite(element.center.lon)) {
    return { lat: element.center.lat, lng: element.center.lon };
  }
  return null;
}


function getElevation(tags) {
  const candidates = [
    tags.ele,
    tags['ele:msl'],
    tags['free_flying:altitude'],
    tags['takeoff:altitude']
  ];

  for (const candidate of candidates) {
    if (candidate === undefined || candidate === null) {
      continue;
    }

    const elevation = parseFloat(String(candidate).replace(',', '.'));
    if (Number.isFinite(elevation)) {
      return elevation;
    }
  }

  return 0;
}


/**
 * Converts an Overpass response into the GeoJSON shape used by the site form.
 * @param {object} data - Overpass JSON
 * @param {number} lat - requested latitude
 * @param {number} lng - requested longitude
 * @returns {{type: string, features: Array, source: string}}
 */
export function parseOverpassResponse(data, lat, lng) {
  const elements = (data && data.elements) || [];
  const features = [];
  const seen = new Set();

  elements.forEach(element => {
    const tags = element.tags || {};
    if (tags['free_flying:site'] === 'landing') {
      return;
    }

    const coordinates = getElementCoordinates(element);
    if (!coordinates) {
      return;
    }

    const name = tags.name || tags['name:en'] || tags.ref || 'Free flight site';
    const key = `${name}|${coordinates.lat.toFixed(5)}|${coordinates.lng.toFixed(5)}`;
    if (seen.has(key)) {
      return;
    }
    seen.add(key);

    features.push({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [coordinates.lng, coordinates.lat]
      },
      properties: {
        name,
        distance: getDistanceMeters(lat, lng, coordinates.lat, coordinates.lng),
        takeoff_altitude: getElevation(tags), // eslint-disable-line camelcase
        source: 'OpenStreetMap',
        osmType: element.type,
        osmId: element.id
      }
    });
  });

  features.sort((a, b) => a.properties.distance - b.properties.distance);

  return {
    type: 'FeatureCollection',
    features: features.slice(0, MAX_RESULTS),
    source: 'OpenStreetMap'
  };
}


/**
 * Fills missing takeoff altitudes using the configured terrain elevation
 * provider (OpenTopoData by default, Google if configured).
 * @param {object} data - site proposal FeatureCollection
 * @param {function} [getElevations] - injectable elevation lookup for tests
 * @returns {Promise<object>} - the same FeatureCollection, enriched in place
 */
export async function enrichSiteProposals(
  data,
  getElevations = locations => elevationService.getElevations(locations)
) {
  if (!data || !Array.isArray(data.features) || !data.features.length) {
    return data;
  }

  const missingIndexes = [];
  data.features.forEach((feature, index) => {
    const properties = feature.properties || {};
    const takeoffAltitude = properties.takeoff_altitude; // eslint-disable-line camelcase
    if (takeoffAltitude === undefined ||
      takeoffAltitude === null ||
      takeoffAltitude === 0
    ) {
      missingIndexes.push(index);
    }
  });

  if (!missingIndexes.length) {
    return data;
  }

  const locations = missingIndexes.map(index => {
    const coordinates = data.features[index].geometry.coordinates;
    return { lat: coordinates[1], lng: coordinates[0] };
  });

  try {
    const elevations = await getElevations(locations);
    missingIndexes.forEach((featureIndex, locationIndex) => {
      const elevation = elevations[locationIndex];
      if (Number.isFinite(elevation)) {
        data.features[featureIndex].properties.takeoff_altitude = Math.round(elevation); // eslint-disable-line camelcase
      }
    });
  } catch (error) {
    // Proposals are still useful without an altitude; the pilot can edit it.
  }

  return data;
}


function describeError(error) {
  if (!error) {
    return 'unknown error';
  }
  if (error.response && error.response.status) {
    return `HTTP ${error.response.status}`;
  }
  if (error.code === 'ECONNABORTED') {
    return 'request timed out';
  }
  return error.message || 'request failed';
}


function fetchParaglidingEarth(lat, lng, dist, distUnit, http) {
  return http
    .get(PARAGLIDING_EARTH_URL, {
      params: {
        lat,
        lng,
        distance: getDistanceKm(dist, distUnit)
      },
      timeout: PARAGLIDING_EARTH_TIMEOUT
    })
    .then(response => {
      const data = response.data;
      if (!data || data.type !== 'FeatureCollection' || !Array.isArray(data.features)) {
        throw new Error('invalid response');
      }
      return data;
    });
}


async function fetchOverpass(lat, lng, radiusMeters, http) {
  const body = `data=${encodeURIComponent(buildOverpassQuery(lat, lng, radiusMeters))}`;
  let lastError = null;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const response = await http.post(endpoint.url, body, {
        headers: Object.assign({
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': OVERPASS_USER_AGENT
        }, endpoint.headers || {}),
        timeout: endpoint.timeout
      });
      const data = response.data;

      // Some Overpass mirrors return an HTML error page with HTTP 200. Treat
      // anything without an elements array as a failed endpoint so the next
      // mirror gets a chance instead of returning an empty site list.
      if (!data || typeof data !== 'object' || !Array.isArray(data.elements)) {
        throw new Error('invalid response');
      }

      return parseOverpassResponse(data, lat, lng);
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError;
}


/**
 * Gets site proposals from ParaglidingEarth, falling back to OpenStreetMap
 * Overpass when it fails or has no sites in the area.
 * @param {object} params
 * @param {number|string} params.lat
 * @param {number|string} params.lng
 * @param {number|string} params.dist - search radius in the pilot's unit
 * @param {string} [params.distUnit] - 'km' or 'mi'
 * @param {object} [http] - injectable HTTP client (for tests)
 * @returns {Promise<{data: object, provider: string}>}
 */
export async function getSiteProposals({ lat, lng, dist, distUnit }, http = axios) {
  const latitude = parseFloat(lat);
  const longitude = parseFloat(lng);

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    throw new Error('Invalid coordinates for site proposal.');
  }

  const radiusMeters = getRadiusMeters(dist, distUnit);
  let primaryResult = null;
  let primaryError = null;

  try {
    primaryResult = await fetchParaglidingEarth(latitude, longitude, dist, distUnit, http);
  } catch (error) {
    primaryError = error;
  }

  if (primaryResult && primaryResult.features.length > 0) {
    return { data: primaryResult, provider: PROVIDERS.paraglidingEarth };
  }

  try {
    const fallback = await fetchOverpass(latitude, longitude, radiusMeters, http);
    return { data: fallback, provider: PROVIDERS.overpass };
  } catch (fallbackError) {
    if (primaryResult) {
      return { data: primaryResult, provider: PROVIDERS.paraglidingEarth };
    }

    const error = new Error(
      'Site proposals are unavailable. ' +
      `${PROVIDERS.paraglidingEarth}: ${describeError(primaryError)}. ` +
      `${PROVIDERS.overpass}: ${describeError(fallbackError)}.`
    );
    error.primaryProvider = PROVIDERS.paraglidingEarth;
    error.fallbackProvider = PROVIDERS.overpass;
    error.primaryReason = describeError(primaryError);
    error.fallbackReason = describeError(fallbackError);
    throw error;
  }
}


export { getDistanceMeters, getRadiusMeters };
