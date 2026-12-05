import { expect } from 'chai';
import {
  buildOverpassQuery,
  enrichSiteProposals,
  getRadiusMeters,
  getSiteProposals,
  parseOverpassResponse
} from '../../src/server/helpers/get-site-proposals';


const coordinates = { lat: -20.2737, lng: -70.1103 };

function makePrimaryResponse(features) {
  return {
    data: {
      type: 'FeatureCollection',
      features
    }
  };
}

function makeOverpassResponse(elements) {
  return { data: { elements } };
}


describe('getSiteProposals', () => {
  it('uses ParaglidingEarth results without calling the fallback', async () => {
    let postCalled = false;
    const http = {
      get: () => Promise.resolve(makePrimaryResponse([ {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [-70.11, -20.27] },
        properties: {
          name: 'Primary site',
          distance: 100,
          takeoff_altitude: 500 // eslint-disable-line camelcase
        }
      } ])),
      post: () => {
        postCalled = true;
        return Promise.resolve(makeOverpassResponse([]));
      }
    };

    const result = await getSiteProposals({
      ...coordinates,
      dist: 2,
      distUnit: 'km'
    }, http);

    expect(result.provider).to.equal('ParaglidingEarth');
    expect(result.data.features).to.have.length(1);
    expect(result.data.features[0].properties.name).to.equal('Primary site');
    expect(postCalled).to.equal(false);
  });

  it('falls back to OpenStreetMap when ParaglidingEarth fails', async () => {
    const calls = [];
    const http = {
      get: () => Promise.reject({ response: { status: 503 } }),
      post: (url, body) => {
        calls.push({ url, body });
        return Promise.resolve(makeOverpassResponse([
          {
            type: 'node',
            id: 1,
            lat: -20.2737,
            lon: -70.1103,
            tags: {
              name: 'Launch',
              sport: 'free_flying',
              'free_flying:site': 'takeoff',
              ele: '650'
            }
          },
          {
            type: 'node',
            id: 2,
            lat: -20.2740,
            lon: -70.1120,
            tags: {
              name: 'Landing',
              sport: 'free_flying',
              'free_flying:site': 'landing'
            }
          },
          {
            type: 'way',
            id: 3,
            center: { lat: -20.2750, lon: -70.1130 },
            tags: {
              name: 'Launch ridge',
              sport: 'paragliding',
              ele: '700'
            }
          }
        ]));
      }
    };

    const result = await getSiteProposals({
      ...coordinates,
      dist: 2,
      distUnit: 'km'
    }, http);

    expect(result.provider).to.equal('OpenStreetMap Overpass');
    expect(result.data.source).to.equal('OpenStreetMap');
    expect(result.data.features).to.have.length(2);
    expect(result.data.features[0].properties.name).to.equal('Launch');
    expect(result.data.features[0].properties.takeoff_altitude).to.equal(650);
    expect(result.data.features[0].properties.distance).to.be.closeTo(0, 1);
    expect(result.data.features[1].properties.name).to.equal('Launch ridge');
    expect(calls).to.have.length(1);
    expect(calls[0].url).to.contain('overpass');
    expect(decodeURIComponent(calls[0].body)).to.contain('around:2000');
  });

  it('falls back when ParaglidingEarth returns no sites', async () => {
    const http = {
      get: () => Promise.resolve(makePrimaryResponse([])),
      post: () => Promise.resolve(makeOverpassResponse([ {
        type: 'node',
        id: 10,
        lat: -20.2737,
        lon: -70.1103,
        tags: { name: 'Fallback site', sport: 'free_flying' }
      } ]))
    };

    const result = await getSiteProposals({
      ...coordinates,
      dist: 2,
      distUnit: 'km'
    }, http);

    expect(result.provider).to.equal('OpenStreetMap Overpass');
    expect(result.data.features[0].properties.name).to.equal('Fallback site');
    expect(result.data.features[0].properties.takeoff_altitude).to.equal(0);
  });

  it('reports both failing providers when primary and fallback fail', async () => {
    const http = {
      get: () => Promise.reject({ response: { status: 503 } }),
      post: () => Promise.reject({ response: { status: 429 } })
    };

    let error = null;
    try {
      await getSiteProposals({ ...coordinates, dist: 2, distUnit: 'km' }, http);
    } catch (caught) {
      error = caught;
    }

    expect(error).to.be.an('error');
    expect(error.message).to.contain('ParaglidingEarth: HTTP 503');
    expect(error.message).to.contain('OpenStreetMap Overpass: HTTP 429');
    expect(error.primaryProvider).to.equal('ParaglidingEarth');
    expect(error.fallbackProvider).to.equal('OpenStreetMap Overpass');
  });

  it('tries the next Overpass mirror when one returns an error page with HTTP 200', async () => {
    const calls = [];
    const http = {
      get: () => Promise.reject({ response: { status: 503 } }),
      post: (url, body, config) => {
        calls.push({ url, headers: config && config.headers });
        if (calls.length === 1) {
          return Promise.resolve({ data: '<html>overpass error</html>' });
        }
        return Promise.resolve(makeOverpassResponse([ {
          type: 'node',
          id: 20,
          lat: -20.2737,
          lon: -70.1103,
          tags: { name: 'Working mirror', sport: 'free_flying' }
        } ]));
      }
    };

    const result = await getSiteProposals({
      ...coordinates,
      dist: 2,
      distUnit: 'km'
    }, http);

    expect(result.provider).to.equal('OpenStreetMap Overpass');
    expect(result.data.features[0].properties.name).to.equal('Working mirror');
    expect(calls).to.have.length(2);
    expect(calls[1].url).to.contain('api.overpass-turbo.eu');
    expect(calls[1].headers.Referer).to.equal('https://overpass-turbo.eu/');
  });

  it('reports an invalid Overpass response when every mirror returns an error page', async () => {
    const http = {
      get: () => Promise.reject({ response: { status: 503 } }),
      post: () => Promise.resolve({ data: '<html>overpass error</html>' })
    };

    let error = null;
    try {
      await getSiteProposals({ ...coordinates, dist: 2, distUnit: 'km' }, http);
    } catch (caught) {
      error = caught;
    }

    expect(error).to.be.an('error');
    expect(error.message).to.contain('OpenStreetMap Overpass: invalid response');
  });

  it('converts the pilot distance unit into the fallback radius', () => {
    expect(getRadiusMeters(2, 'km')).to.equal(2000);
    expect(getRadiusMeters(2, 'mi')).to.be.closeTo(3218.688, 0.01);
  });
});


describe('enrichSiteProposals', () => {
  it('fills only missing takeoff altitudes from the terrain provider', async () => {
    let receivedLocations = null;
    const data = {
      type: 'FeatureCollection',
      features: [
        {
          geometry: { type: 'Point', coordinates: [6.1, 45.9] },
          properties: { name: 'Missing altitude', 'takeoff_altitude': 0 }
        },
        {
          geometry: { type: 'Point', coordinates: [6.2, 45.8] },
          properties: { name: 'Known altitude', 'takeoff_altitude': 650 }
        }
      ]
    };

    const result = await enrichSiteProposals(data, locations => {
      receivedLocations = locations;
      return Promise.resolve([ 1234.6 ]);
    });

    expect(receivedLocations).to.deep.equal([ { lat: 45.9, lng: 6.1 } ]);
    expect(result.features[0].properties.takeoff_altitude).to.equal(1235); // eslint-disable-line camelcase
    expect(result.features[1].properties.takeoff_altitude).to.equal(650); // eslint-disable-line camelcase
  });

  it('keeps proposals when the elevation provider fails', async () => {
    const data = {
      type: 'FeatureCollection',
      features: [
        {
          geometry: { type: 'Point', coordinates: [6.1, 45.9] },
          properties: { name: 'No altitude', 'takeoff_altitude': 0 }
        }
      ]
    };

    const result = await enrichSiteProposals(data, () => Promise.reject(new Error('down')));

    expect(result.features[0].properties.takeoff_altitude).to.equal(0); // eslint-disable-line camelcase
  });

  it('does not call the elevation provider when altitudes are known', async () => {
    let called = false;
    const data = {
      type: 'FeatureCollection',
      features: [
        {
          geometry: { type: 'Point', coordinates: [6.1, 45.9] },
          properties: { name: 'Known', 'takeoff_altitude': 800 }
        }
      ]
    };

    await enrichSiteProposals(data, () => {
      called = true;
      return Promise.resolve([ 1 ]);
    });

    expect(called).to.equal(false);
  });
});

describe('parseOverpassResponse', () => {
  it('deduplicates sites and keeps the closest first', () => {
    const result = parseOverpassResponse({
      elements: [
        {
          type: 'node',
          id: 1,
          lat: -20.28,
          lon: -70.11,
          tags: { name: 'Far site', ele: '100' }
        },
        {
          type: 'node',
          id: 2,
          lat: -20.2737,
          lon: -70.1103,
          tags: { name: 'Close site', ele: '200,5' }
        },
        {
          type: 'node',
          id: 3,
          lat: -20.2737,
          lon: -70.1103,
          tags: { name: 'Close site', ele: '200' }
        }
      ]
    }, coordinates.lat, coordinates.lng);

    expect(result.features).to.have.length(2);
    expect(result.features[0].properties.name).to.equal('Close site');
    expect(result.features[0].properties.takeoff_altitude).to.equal(200.5);
    expect(result.features[1].properties.name).to.equal('Far site');
  });

  it('finds both takeoff sites near Obereichstätt and skips the landing', () => {
    const result = parseOverpassResponse({
      elements: [
        {
          type: 'way',
          id: 1273734812,
          center: { lat: 48.898886583333336, lon: 11.127785175 },
          tags: {
            name: 'Schleppstrecke Schernfeld',
            sport: 'free_flying',
            'free_flying:site': 'takeoff'
          }
        },
        {
          type: 'way',
          id: 1273734813,
          center: { lat: 48.89674327777778, lon: 11.134603777777777 },
          tags: {
            name: 'Startplatz Obereichstätt',
            sport: 'free_flying',
            'free_flying:site': 'takeoff'
          }
        },
        {
          type: 'node',
          id: 13192250936,
          lat: 48.891116,
          lon: 11.1324362,
          tags: {
            name: 'Landeplatz Obereichstätt',
            sport: 'free_flying',
            'free_flying:site': 'landing'
          }
        }
      ]
    }, 48.8988456, 11.1280397);

    expect(result.features).to.have.length(2);
    expect(result.features[0].properties.name).to.equal('Schleppstrecke Schernfeld');
    expect(result.features[0].properties.distance).to.be.lessThan(100);
    expect(result.features[1].properties.name).to.equal('Startplatz Obereichstätt');
    expect(result.features[1].properties.distance).to.be.closeTo(534, 10);
  });

  it('builds an Overpass query for takeoff and free-flight sites', () => {
    const query = buildOverpassQuery(45, 6, 2000);

    expect(query).to.contain('node(around:2000,45,6)["sport"="free_flying"]');
    expect(query).to.contain('["sport"="paragliding"]');
    expect(query).to.contain('["free_flying:site"="takeoff"]');
    expect(query).to.contain('out center tags');
  });
});
