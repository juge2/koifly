import dataService from '../services/data-service';
import GoogleMapFacade from './google-map-facade';
import LeafletMapFacade from './leaflet-map-facade';
import MapProviderService from '../services/map-provider-service';


const FACADES = {
  [MapProviderService.keys.google]: GoogleMapFacade,
  [MapProviderService.keys.osm]: LeafletMapFacade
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
    const Facade = FACADES[providerKey] || FACADES[MapProviderService.getDefault2DProviderKey()];

    return Facade.createPromise();
  }
};


export default MapFacade;
