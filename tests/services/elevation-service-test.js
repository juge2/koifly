import { expect } from 'chai';
import elevationService from '../../src/services/elevation-service';


function parseLocations(url) {
  const locations = url.split('locations=')[1].split('&')[0];
  return locations.split('|');
}


function makePoints(count, lat = 45, lng = 6) {
  return Array.from({ length: count }, (unused, index) => ({
    lat: lat + index * 0.001,
    lng: lng + index * 0.001
  }));
}


function makeOpenTopoDataMock(onRequest) {
  const calls = [];
  const httpGet = url => {
    calls.push(url);
    const results = parseLocations(url).map((location, index) => {
      return { elevation: onRequest(url, location, index) };
    });
    return Promise.resolve({ status: 'OK', results });
  };
  return { calls, httpGet };
}


describe('elevationService', () => {
  describe('OpenTopoData', () => {
    it('batches locations and selects EU-DEM in Europe', async () => {
      const mock = makeOpenTopoDataMock((url, location) => {
        const lng = Number(location.split(',')[1]);
        return 1000 + Math.round((lng - 6) / 0.001);
      });
      const points = makePoints(150);

      const elevations = await elevationService.getElevations(points, {
        httpGet: mock.httpGet,
        openTopoDataIntervalMs: 0
      });

      expect(elevations).to.have.length(150);
      expect(elevations[0]).to.equal(1000);
      expect(elevations[99]).to.equal(1099);
      expect(elevations[149]).to.equal(1149);
      expect(mock.calls).to.have.length(2);
      mock.calls.forEach(url => {
        expect(url).to.contain('/v1/eudem25m');
      });
    });

    it('uses SRTM outside Europe', async () => {
      const mock = makeOpenTopoDataMock(() => 200);
      const points = makePoints(2, -30, 140);

      const elevations = await elevationService.getElevations(points, {
        httpGet: mock.httpGet,
        openTopoDataIntervalMs: 0
      });

      expect(elevations).to.deep.equal([200, 200]);
      expect(mock.calls).to.have.length(1);
      expect(mock.calls[0]).to.contain('/v1/srtm30m');
    });

    it('fills missing primary elevations from the fallback dataset', async () => {
      const mock = makeOpenTopoDataMock((url, location, index) => {
        if (url.includes('eudem25m')) {
          return index === 0 ? null : 900;
        }
        return 123;
      });
      const points = makePoints(2);

      const elevations = await elevationService.getElevations(points, {
        httpGet: mock.httpGet,
        openTopoDataIntervalMs: 0
      });

      expect(elevations).to.deep.equal([123, 900]);
      expect(mock.calls).to.have.length(2);
      expect(mock.calls[0]).to.contain('/v1/eudem25m');
      expect(mock.calls[1]).to.contain('/v1/srtm30m');
    });

    it('keeps unknown elevations as null', async () => {
      const mock = makeOpenTopoDataMock(() => null);
      const points = makePoints(1, -30, 140);

      const elevations = await elevationService.getElevations(points, {
        httpGet: mock.httpGet,
        openTopoDataIntervalMs: 0
      });

      expect(elevations).to.deep.equal([ null ]);
    });
  });

  describe('Google', () => {
    it('uses the Google Elevation API when selected with a key', async () => {
      const calls = [];
      const httpGet = url => {
        calls.push(url);
        return Promise.resolve({
          status: 'OK',
          results: parseLocations(url).map(() => ({ elevation: 321 }))
        });
      };

      const elevations = await elevationService.getElevations(makePoints(3), {
        provider: 'google',
        googleApiKey: 'test-key',
        httpGet
      });

      expect(elevations).to.deep.equal([321, 321, 321]);
      expect(calls).to.have.length(1);
      expect(calls[0]).to.contain('maps.googleapis.com/maps/api/elevation');
      expect(calls[0]).to.contain('key=test-key');
    });

    it('falls back to OpenTopoData without a Google key', async () => {
      const calls = [];
      const httpGet = url => {
        calls.push(url);
        return Promise.resolve({
          status: 'OK',
          results: parseLocations(url).map(() => ({ elevation: 1 }))
        });
      };

      await elevationService.getElevations(makePoints(1), {
        provider: 'google',
        googleApiKey: null,
        httpGet,
        openTopoDataIntervalMs: 0
      });

      expect(calls[0]).to.contain('api.opentopodata.org');
    });
  });

  it('returns an empty array for no locations', async () => {
    expect(await elevationService.getElevations([])).to.deep.equal([]);
  });
});
