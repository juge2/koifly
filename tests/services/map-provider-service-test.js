import { expect } from 'chai';
import frontendAssets from '../../src/frontend-assets';
import MapProviderService from '../../src/services/map-provider-service';
import uiStateService from '../../src/services/ui-state-service';


const createStorageMock = () => {
  const data = {};
  return {
    getItem: key => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = String(value);
    },
    removeItem: key => {
      delete data[key];
    }
  };
};


describe('MapProviderService', () => {
  beforeEach(() => {
    uiStateService.reset();
    // jsdom does not provide localStorage for the default opaque origin
    Object.defineProperty(global, 'localStorage', {
      value: createStorageMock(),
      configurable: true,
      writable: true
    });
  });

  afterEach(() => {
    MapProviderService.clearStoredProviderKey();
    uiStateService.reset();
  });

  describe('getAvailableProviders', () => {
    it('offers Cesium as a self-hosted provider', () => {
      const keys = MapProviderService.getAvailableProviders().map(provider => provider.key);

      expect(keys).to.include('cesium');
    });

    it('offers Google Maps when an API key is configured', () => {
      const keys = MapProviderService.getAvailableProviders().map(provider => provider.key);

      expect(keys).to.include('google');
    });

    it('offers OpenStreetMap without any API key', () => {
      const originalKey = frontendAssets.googleMapsApiKey;
      frontendAssets.googleMapsApiKey = null;

      try {
        const keys = MapProviderService.getAvailableProviders().map(provider => provider.key);

        expect(keys).to.include('osm');
        expect(keys).to.not.include('google');
      } finally {
        frontendAssets.googleMapsApiKey = originalKey;
      }
    });
  });

  describe('isAvailable', () => {
    it('returns false for unknown providers', () => {
      expect(MapProviderService.isAvailable('something-else')).to.equal(false);
    });

    it('returns true for Cesium', () => {
      expect(MapProviderService.isAvailable('cesium')).to.equal(true);
    });

    it('returns true for OpenStreetMap', () => {
      expect(MapProviderService.isAvailable('osm')).to.equal(true);
    });
  });

  describe('getDefaultProviderKey', () => {
    it('falls back to OpenStreetMap without a Google key', () => {
      const originalKey = frontendAssets.googleMapsApiKey;
      frontendAssets.googleMapsApiKey = null;

      try {
        expect(MapProviderService.getDefaultProviderKey()).to.equal('osm');
        expect(MapProviderService.getDefault2DProviderKey()).to.equal('osm');
      } finally {
        frontendAssets.googleMapsApiKey = originalKey;
      }
    });

    it('prefers Google Maps as the 2D default when a key is configured', () => {
      const originalKey = frontendAssets.googleMapsApiKey;
      frontendAssets.googleMapsApiKey = 'test-key';

      try {
        expect(MapProviderService.getDefault2DProviderKey()).to.equal('google');
      } finally {
        frontendAssets.googleMapsApiKey = originalKey;
      }
    });
  });

  describe('get2DProviderKey', () => {
    it('keeps the pilot 2D provider', () => {
      expect(MapProviderService.get2DProviderKey({ mapProvider: 'osm' })).to.equal('osm');
    });

    it('falls back to the default 2D provider for Cesium', () => {
      expect(MapProviderService.get2DProviderKey({ mapProvider: 'cesium' }))
        .to.equal(MapProviderService.getDefault2DProviderKey());
    });

    it('uses the pilot 2D preference when a Cesium override is stored', () => {
      MapProviderService.setStoredProviderKey('cesium');

      expect(MapProviderService.get2DProviderKey({ mapProvider: 'osm' })).to.equal('osm');
    });

    it('prefers a stored 2D override over the pilot preference', () => {
      MapProviderService.setStoredProviderKey('osm');

      expect(MapProviderService.get2DProviderKey({ mapProvider: 'google' })).to.equal('osm');
    });

    it('falls back to the default 2D provider without a pilot', () => {
      expect(MapProviderService.get2DProviderKey(null))
        .to.equal(MapProviderService.getDefault2DProviderKey());
    });
  });

  describe('OpenStreetMap configuration', () => {
    it('returns the public OSM tile server by default', () => {
      expect(MapProviderService.getOsmTileUrl()).to.equal('https://tile.openstreetmap.org/{z}/{x}/{y}.png');
    });

    it('uses a configured tile server', () => {
      const originalUrl = frontendAssets.osmTileUrl;
      frontendAssets.osmTileUrl = 'https://tiles.example.com/{z}/{x}/{y}.png';

      try {
        expect(MapProviderService.getOsmTileUrl()).to.equal('https://tiles.example.com/{z}/{x}/{y}.png');
      } finally {
        frontendAssets.osmTileUrl = originalUrl;
      }
    });

    it('returns a configured tile attribution', () => {
      const originalAttribution = frontendAssets.osmAttribution;
      frontendAssets.osmAttribution = 'My tiles';

      try {
        expect(MapProviderService.getOsmAttribution()).to.equal('My tiles');
      } finally {
        frontendAssets.osmAttribution = originalAttribution;
      }
    });

    it('returns the public Nominatim server by default', () => {
      expect(MapProviderService.getNominatimUrl()).to.equal('https://nominatim.openstreetmap.org');
    });

    it('returns the Open-Meteo elevation service by default', () => {
      expect(MapProviderService.getOsmElevationUrl())
        .to.equal('https://api.open-meteo.com/v1/elevation');
    });

    it('offers map, topo, terrain and satellite styles', () => {
      const values = MapProviderService.getOsmMapTypes().map(type => type.value);
      expect(values).to.deep.equal(['map', 'topo', 'terrain', 'satellite']);
    });

    it('returns tile configuration for each OSM map style', () => {
      const map = MapProviderService.getOsmTileLayer('map');
      const topo = MapProviderService.getOsmTileLayer('topo');
      const terrain = MapProviderService.getOsmTileLayer('terrain');
      const satellite = MapProviderService.getOsmTileLayer('satellite');

      expect(map.url).to.equal(MapProviderService.getOsmTileUrl());
      expect(topo.url).to.contain('opentopomap.org');
      expect(topo.maxNativeZoom).to.equal(17);
      expect(terrain.url).to.contain('World_Topo_Map');
      expect(satellite.url).to.contain('World_Imagery');
      [map, topo, terrain, satellite].forEach(layer => {
        expect(layer.attribution).to.be.a('string').and.not.equal('');
      });
    });

    it('persists the selected OSM map style and ignores unknown values', () => {
      expect(MapProviderService.getOsmMapType()).to.equal('map');

      MapProviderService.setOsmMapType('satellite');
      expect(MapProviderService.getOsmMapType()).to.equal('satellite');

      MapProviderService.setOsmMapType('unknown');
      expect(MapProviderService.getOsmMapType()).to.equal('satellite');
    });
  });

  describe('getProviderKey', () => {
    it('uses the pilot setting when it is available', () => {
      expect(MapProviderService.getProviderKey({ mapProvider: 'cesium' })).to.equal('cesium');
    });

    it('falls back to the default for unknown settings', () => {
      expect(MapProviderService.getProviderKey({ mapProvider: 'unknown' }))
        .to.equal(MapProviderService.getDefaultProviderKey());
    });

    it('falls back to the default without a pilot', () => {
      expect(MapProviderService.getProviderKey(null)).to.equal(MapProviderService.getDefaultProviderKey());
    });

    it('prefers the per-browser override', () => {
      MapProviderService.setStoredProviderKey('cesium');

      expect(MapProviderService.getProviderKey({ mapProvider: 'google' })).to.equal('cesium');
    });

    it('ignores an unavailable override', () => {
      MapProviderService.setStoredProviderKey('unknown');

      expect(MapProviderService.getProviderKey(null)).to.equal(MapProviderService.getDefaultProviderKey());
    });
  });

  describe('getCesiumIonToken', () => {
    const originalToken = frontendAssets.cesiumIonToken;

    afterEach(() => {
      frontendAssets.cesiumIonToken = originalToken;
    });

    it('returns null when no token is configured', () => {
      frontendAssets.cesiumIonToken = null;

      expect(MapProviderService.getCesiumIonToken()).to.equal(null);
    });

    it('returns the configured token', () => {
      frontendAssets.cesiumIonToken = 'test-token';

      expect(MapProviderService.getCesiumIonToken()).to.equal('test-token');
    });
  });
});
