import axios from 'axios';
import frontendAssets from '../frontend-assets';


const DEFAULT_OPEN_TOPO_DATA_URL = 'https://api.opentopodata.org';
const DEFAULT_OPEN_TOPO_DATA_DATASET = null; // auto-select EU-DEM in Europe, SRTM elsewhere
const DEFAULT_OPEN_TOPO_DATA_FALLBACK_DATASET = 'srtm30m';
const DEFAULT_OPEN_TOPO_DATA_INTERVAL_MS = 1100; // public API limit: 1 request per second
const REQUEST_TIMEOUT_MS = 20000;

const BATCH_SIZE = 100; // OpenTopoData allows at most 100 locations per request
const GOOGLE_BATCH_SIZE = 100; // Google allows up to 512, 100 keeps requests short

const GOOGLE_ELEVATION_URL = 'https://maps.googleapis.com/maps/api/elevation/json';

// Rough EU-DEM coverage: continental Europe and the British Isles.
const EUROPE_BOUNDS = {
  minLat: 34,
  maxLat: 72,
  minLng: -25,
  maxLng: 45
};

let nextOpenTopoDataRequestAt = 0;


function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}


function defaultHttpGet(url) {
  return axios
    .get(url, { timeout: REQUEST_TIMEOUT_MS })
    .then(response => response.data);
}


function isInEurope(location) {
  return location.lat >= EUROPE_BOUNDS.minLat &&
    location.lat <= EUROPE_BOUNDS.maxLat &&
    location.lng >= EUROPE_BOUNDS.minLng &&
    location.lng <= EUROPE_BOUNDS.maxLng;
}


function getOpenTopoDataDataset(location, config) {
  if (config.openTopoDataDataset) {
    return config.openTopoDataDataset;
  }
  return isInEurope(location) ? 'eudem25m' : 'srtm30m';
}


/**
 * Spaces OpenTopoData calls to respect the public API rate limit.
 * The counter is updated synchronously so concurrent lookups don't collide.
 * @param {number} intervalMs
 */
async function waitForOpenTopoDataSlot(intervalMs) {
  if (!intervalMs || intervalMs <= 0) {
    return;
  }

  const now = Date.now();
  const wait = Math.max(0, nextOpenTopoDataRequestAt - now);
  nextOpenTopoDataRequestAt = Math.max(now, nextOpenTopoDataRequestAt) + intervalMs;

  if (wait > 0) {
    await sleep(wait);
  }
}


function pickOption(options, key, fallback) {
  if (options[key] !== undefined) {
    return options[key];
  }
  if (frontendAssets[key] !== undefined) {
    return frontendAssets[key];
  }
  return fallback;
}


function getConfig(options = {}) {
  return {
    provider: options.provider || frontendAssets.elevationProvider || 'opentopodata',
    googleApiKey: pickOption(options, 'googleApiKey', frontendAssets.googleMapsApiKey || null),
    openTopoDataUrl: pickOption(options, 'openTopoDataUrl', DEFAULT_OPEN_TOPO_DATA_URL),
    openTopoDataDataset: pickOption(
      options,
      'openTopoDataDataset',
      DEFAULT_OPEN_TOPO_DATA_DATASET
    ),
    openTopoDataFallbackDataset: pickOption(
      options,
      'openTopoDataFallbackDataset',
      DEFAULT_OPEN_TOPO_DATA_FALLBACK_DATASET
    ),
    openTopoDataIntervalMs: pickOption(
      options,
      'openTopoDataIntervalMs',
      DEFAULT_OPEN_TOPO_DATA_INTERVAL_MS
    ),
    httpGet: options.httpGet || defaultHttpGet
  };
}


function composeLocations(locations) {
  return locations.map(location => `${location.lat},${location.lng}`).join('|');
}


function requestOpenTopoDataBatch(url, dataset, locations, httpGet) {
  const requestUrl = `${url}/v1/${dataset}?locations=${composeLocations(locations)}`;

  return httpGet(requestUrl).then(data => {
    if (!data || data.status !== 'OK' || !Array.isArray(data.results)) {
      throw new Error(`OpenTopoData request failed (${dataset}).`);
    }

    return data.results.map(result => (
      result && Number.isFinite(result.elevation) ? result.elevation : null
    ));
  });
}


function collectOpenTopoDataset(dataset, locationIndexes, results, locations, config) {
  const batches = [];

  for (let start = 0; start < locationIndexes.length; start += BATCH_SIZE) {
    batches.push(locationIndexes.slice(start, start + BATCH_SIZE));
  }

  return batches.reduce((promise, batchIndexes) => {
    return promise
      .then(() => waitForOpenTopoDataSlot(config.openTopoDataIntervalMs))
      .then(() => requestOpenTopoDataBatch(
        config.openTopoDataUrl,
        dataset,
        batchIndexes.map(index => locations[index]),
        config.httpGet
      ))
      .then(elevations => {
        batchIndexes.forEach((locationIndex, index) => {
          results[locationIndex] = elevations[index] === undefined ? null : elevations[index];
        });
      });
  }, Promise.resolve());
}


async function getOpenTopoDataElevations(locations, config) {
  const results = new Array(locations.length).fill(null);
  const datasets = new Map();

  locations.forEach((location, index) => {
    const dataset = getOpenTopoDataDataset(location, config);
    if (!datasets.has(dataset)) {
      datasets.set(dataset, []);
    }
    datasets.get(dataset).push(index);
  });

  for (const [dataset, indexes] of datasets) {
    await collectOpenTopoDataset(dataset, indexes, results, locations, config);
  }

  // EU-DEM doesn't cover some coastal or non-European locations. Fill the gaps
  // with the global SRTM dataset.
  const fallbackDataset = config.openTopoDataFallbackDataset;
  if (fallbackDataset) {
    const missingIndexes = results
      .map((elevation, index) => (elevation === null ? index : -1))
      .filter(index => index >= 0)
      .filter(index => getOpenTopoDataDataset(locations[index], config) !== fallbackDataset);

    if (missingIndexes.length) {
      await collectOpenTopoDataset(fallbackDataset, missingIndexes, results, locations, config);
    }
  }

  return results;
}


function requestGoogleBatch(locations, apiKey, httpGet) {
  const requestUrl = `${GOOGLE_ELEVATION_URL}?locations=${composeLocations(locations)}` +
    `&key=${encodeURIComponent(apiKey)}`;

  return httpGet(requestUrl).then(data => {
    if (!data || data.status !== 'OK' || !Array.isArray(data.results)) {
      throw new Error(`Google elevation request failed (${(data && data.status) || 'unknown'}).`);
    }

    return data.results.map(result => (
      result && Number.isFinite(result.elevation) ? result.elevation : null
    ));
  });
}


async function getGoogleElevations(locations, config) {
  const results = new Array(locations.length).fill(null);
  const batches = [];

  for (let start = 0; start < locations.length; start += GOOGLE_BATCH_SIZE) {
    batches.push(locations.slice(start, start + GOOGLE_BATCH_SIZE));
  }

  for (let batchIndex = 0; batchIndex < batches.length; batchIndex++) {
    const batch = batches[batchIndex];
    const elevations = await requestGoogleBatch(batch, config.googleApiKey, config.httpGet);
    const offset = batchIndex * GOOGLE_BATCH_SIZE;

    elevations.forEach((elevation, index) => {
      results[offset + index] = elevation === undefined ? null : elevation;
    });
  }

  return results;
}


const PROVIDERS = {
  opentopodata: {
    isAvailable: () => true,
    getElevations: getOpenTopoDataElevations
  },
  google: {
    isAvailable: config => Boolean(config.googleApiKey),
    getElevations: getGoogleElevations
  }
};


const elevationService = {
  providers: Object.keys(PROVIDERS),

  /**
   * Resolves the elevation provider requested by the configuration, falling
   * back to OpenTopoData when the requested provider has no API key.
   * @param {object} [options]
   * @returns {string}
   */
  getProviderKey(options = {}) {
    const config = getConfig(options);

    if (!config.provider) {
      return 'opentopodata';
    }

    const provider = PROVIDERS[config.provider];
    return provider && provider.isAvailable(config) ? config.provider : 'opentopodata';
  },

  /**
   * Looks up terrain elevations for a list of coordinates.
   * @param {Array<{lat: number, lng: number}>} locations
   * @param {object} [options]
   * @param {string} [options.provider] - 'opentopodata' or 'google'
   * @param {string} [options.googleApiKey]
   * @param {string} [options.openTopoDataUrl]
   * @param {string} [options.openTopoDataDataset]
   * @param {string} [options.openTopoDataFallbackDataset]
   * @param {number} [options.openTopoDataIntervalMs]
   * @param {function} [options.httpGet] - injectable HTTP client for tests
   * @returns {Promise<Array<number|null>>} - elevations in meters, one per location
   */
  getElevations(locations, options = {}) {
    if (!locations || !locations.length) {
      return Promise.resolve([]);
    }

    const config = getConfig(options);
    const providerKey = this.getProviderKey(options);
    return PROVIDERS[providerKey].getElevations(locations, config);
  }
};


export default elevationService;
