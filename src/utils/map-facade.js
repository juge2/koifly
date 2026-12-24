import dataService from '../services/data-service';
import MapProviderService from '../services/map-provider-service';


const FACADES = {
  [MapProviderService.keys.google]: () => import('./google-map-facade').then(module => module.default),
  [MapProviderService.keys.osm]: () => import('./leaflet-map-facade').then(module => module.default)
};

/**
 * Map facade used by the 2D map components. Picks the implementation that
 * matches the effective 2D provider (per-browser override, pilot preference,
 * then default) and falls back to the default 2D provider.
 */
const MapFacade = {
  /**
   * @param {object|null} [pilot] - pilot used to resolve the provider,
   * defaults to the pilot loaded in the data store
   * @returns {Promise<object>} - facade instance with the 2D map API
   */
  createPromise(pilot) {
    const effectivePilot = pilot !== undefined
      ? pilot
      : (dataService.store && dataService.store.pilot);
    const providerKey = MapProviderService.get2DProviderKey(effectivePilot);
    const loadFacade = FACADES[providerKey] || FACADES[MapProviderService.getDefault2DProviderKey()];

    return loadFacade().then(Facade => Facade.createPromise());
  }
};


export default MapFacade;
