import { DEFAULT_TERRARIUM_URL } from '../utils/terrarium-terrain-provider';
import frontendAssets from '../frontend-assets';


const STORAGE_KEY = 'koifly-flight-map-provider';

/**
 * Flight map providers. A provider is offered in the UI only when it is available
 * with the current server-side configuration (e.g. an API key is set).
 * To add a provider: add an entry here and implement its map component.
 */
const MAP_PROVIDERS = [
  {
    key: 'google',
    label: 'Google Maps',
    isAvailable: () => Boolean(frontendAssets.googleMapsApiKey)
  },
  {
    key: 'cesium',
    label: 'Cesium 3D',
    isAvailable: () => true
  }
];

const DEFAULT_PROVIDER_KEY = 'google';

const MapProviderService = {
  keys: {
    google: 'google',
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
