import { expect } from 'chai';
import frontendAssets from '../../src/frontend-assets';
import MapProviderService from '../../src/services/map-provider-service';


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
    // jsdom does not provide localStorage for the default opaque origin
    Object.defineProperty(global, 'localStorage', {
      value: createStorageMock(),
      configurable: true,
      writable: true
    });
  });

  afterEach(() => {
    MapProviderService.clearStoredProviderKey();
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
  });

  describe('isAvailable', () => {
    it('returns false for unknown providers', () => {
      expect(MapProviderService.isAvailable('something-else')).to.equal(false);
    });

    it('returns true for Cesium', () => {
      expect(MapProviderService.isAvailable('cesium')).to.equal(true);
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
