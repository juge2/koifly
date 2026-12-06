import { DEFAULT_TERRARIUM_URL } from '../utils/terrarium-terrain-provider';
import frontendAssets from '../frontend-assets';


const STORAGE_KEY = 'koifly-flight-map-provider';

const DEFAULT_OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const DEFAULT_OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const DEFAULT_NOMINATIM_URL = 'https://nominatim.openstreetmap.org';
const DEFAULT_OSM_ELEVATION_URL = 'https://api.open-meteo.com/v1/elevation';

/**
 * Flight map providers. A provider is offered in the UI only when it is available
 * with the current server-side configuration (e.g. an API key is set).
 * To add a provider: add an entry here and implement its map component.
 */
const MAP_PROVIDERS = [
  {
    key: 'google',
    label: 'Google Maps',
    isMap2D: true,
    isAvailable: () => Boolean(frontendAssets.googleMapsApiKey)
  },
  {
    key: 'osm',
    label: 'OpenStreetMap',
    isMap2D: true,
    isAvailable: () => true
  },
  {
    key: 'cesium',
    label: 'Cesium 3D',
    isMap2D: false,
    isAvailable: () => true
  }
];

const DEFAULT_PROVIDER_KEY = 'google';

const MapProviderService = {
  keys: {
    google: 'google',
    osm: 'osm',
    cesium: 'cesium'
  },

  /**
   * @returns {Array<{key: string, label: string}>} - providers available with current configuration
   */
  getAvailableProviders() {
    return MAP_PROVIDERS
      .filter(provider => provider.isAvailable())
      .map(provider => ({ key: provider.key, label: provider.label }));
  },

  /**
   * @param {string} providerKey
   * @returns {boolean}
   */
  isAvailable(providerKey) {
    const provider = MAP_PROVIDERS.find(item => item.key === providerKey);
    return Boolean(provider && provider.isAvailable());
  },

  /**
   * @param {string} providerKey
   * @returns {boolean} - whether the provider renders a 2D map
   */
  isMap2D(providerKey) {
    const provider = MAP_PROVIDERS.find(item => item.key === providerKey);
    return Boolean(provider && provider.isMap2D);
  },

  /**
   * @returns {string} - default provider key, falls back to the first available provider
   */
  getDefaultProviderKey() {
    if (this.isAvailable(DEFAULT_PROVIDER_KEY)) {
      return DEFAULT_PROVIDER_KEY;
    }
    const available = MAP_PROVIDERS.filter(provider => provider.isAvailable());
    return available.length ? available[0].key : DEFAULT_PROVIDER_KEY;
  },

  /**
   * @returns {string} - default 2D provider, Google Maps when it has a key,
   * OpenStreetMap otherwise
   */
  getDefault2DProviderKey() {
    if (this.isAvailable(DEFAULT_PROVIDER_KEY) && this.isMap2D(DEFAULT_PROVIDER_KEY)) {
      return DEFAULT_PROVIDER_KEY;
    }
    const available = MAP_PROVIDERS.filter(provider => provider.isMap2D && provider.isAvailable());
    return available.length ? available[0].key : DEFAULT_PROVIDER_KEY;
  },

  /**
   * Effective provider for the flight view:
   * a per-browser override if set, otherwise the pilot's saved preference,
   * otherwise the default. Unknown or unavailable providers are ignored.
   * @param {object|null} pilot
   * @returns {string}
   */
  getProviderKey(pilot) {
    const stored = this.getStoredProviderKey();
    if (stored && this.isAvailable(stored)) {
      return stored;
    }

    if (pilot && pilot.mapProvider && this.isAvailable(pilot.mapProvider)) {
      return pilot.mapProvider;
    }

    return this.getDefaultProviderKey();
  },

  /**
   * Effective 2D provider for maps that cannot render 3D.
   * A 2D per-browser override wins, then the pilot's 2D preference, then the
   * default 2D provider. A stored Cesium override is ignored here so that the
   * pilot's 2D preference is used when switching back from 3D.
   * @param {object|null} pilot
   * @returns {string}
   */
  get2DProviderKey(pilot) {
    const stored = this.getStoredProviderKey();
    if (stored && this.isAvailable(stored) && this.isMap2D(stored)) {
      return stored;
    }

    if (pilot && pilot.mapProvider && this.isAvailable(pilot.mapProvider) && this.isMap2D(pilot.mapProvider)) {
      return pilot.mapProvider;
    }

    return this.getDefault2DProviderKey();
  },

  /**
   * @returns {string|null} - per-browser flight view override
   */
  getStoredProviderKey() {
    try {
      return localStorage.getItem(STORAGE_KEY);
    } catch (e) {
      return null;
    }
  },

  /**
   * @param {string} providerKey
   */
  setStoredProviderKey(providerKey) {
    try {
      localStorage.setItem(STORAGE_KEY, providerKey);
    } catch (e) { /* ignore */ }
  },

  clearStoredProviderKey() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (e) { /* ignore */ }
  },

  /**
   * @returns {string} - tile URL template with {z}, {x} and {y}
   */
  getOsmTileUrl() {
    return frontendAssets.osmTileUrl || DEFAULT_OSM_TILE_URL;
  },

  /**
   * @returns {string} - attribution HTML shown on the OpenStreetMap tiles
   */
  getOsmAttribution() {
    return frontendAssets.osmAttribution || DEFAULT_OSM_ATTRIBUTION;
  },

  /**
   * @returns {string} - base URL of the Nominatim geocoding service
   */
  getNominatimUrl() {
    return frontendAssets.nominatimUrl || DEFAULT_NOMINATIM_URL;
  },

  /**
   * @returns {string} - CORS enabled elevation service used by the OSM map
   */
  getOsmElevationUrl() {
    return frontendAssets.osmElevationUrl || DEFAULT_OSM_ELEVATION_URL;
  },

  /**
   * @returns {string|null} - optional Cesium ion token from the server configuration
   */
  getCesiumIonToken() {
    return frontendAssets.cesiumIonToken || null;
  },

  /**
   * Terrarium terrain tiles used when no Cesium ion token is configured.
   * Set `cesiumTerrainUrl` to null in the app configuration to keep the globe flat.
   * @returns {string|null} - tile URL template with {z}, {x} and {y}
   */
  getCesiumTerrainUrl() {
    if (frontendAssets.cesiumTerrainUrl === null) {
      return null;
    }
    return frontendAssets.cesiumTerrainUrl || DEFAULT_TERRARIUM_URL;
  },

  getGoogleApiKey() {
    return frontendAssets.googleMapsApiKey || null;
  }
};


export default MapProviderService;
