import { expect } from 'chai';
import Sinon from 'sinon';
import flightHandler, { flightTerrainHandler } from '../../src/server/handlers/flight-handler';
import flightXcHandler from '../../src/server/handlers/flight-xc-handler';
import mediaHandler from '../../src/server/handlers/media-handler';
import { getAccessibleMedia } from '../../src/server/helpers/media-access';
import * as terrainProfile from '../../src/server/helpers/terrain-profile';
import errorTypes from '../../src/errors/error-types';
import Flight from '../../src/orm/models/flights';
import Glider from '../../src/orm/models/gliders';
import Media from '../../src/orm/models/media';
import Pilot from '../../src/orm/models/pilots';
import Site from '../../src/orm/models/sites';
import { createServer } from '../../src/server';


function makeFlight(overrides = {}) {
  const data = Object.assign({
    id: 10,
    pilotId: 2,
    siteId: 3,
    gliderId: 4,
    date: '2026-01-02',
    time: '10:00:00',
    airtime: 60,
    altitude: 1000,
    maxAltitude: 1000,
    minAltitude: 500,
    visibility: 'public',
    see: true,
    igc: 'IGC-CONTENT',
    igcFileName: 'flight.igc',
    notes: null,
    terrainProfile: null,
    altitudeAboveGround: null,
    xcResults: null,
    tags: [],
    remarks: 'Nice flight',
    shareTokenHash: 'secret-hash',
    shareSelector: 'secret-selector'
  }, overrides);
  return Object.assign({}, data, {
    get() {
      return Object.assign({}, data);
    }
  });
}


function stubPublicRelations() {
  Sinon.stub(terrainProfile, 'ensureTerrainProfile').resolves();
  Sinon.stub(Site, 'findByPk').resolves({
    id: 3,
    name: 'Alpha',
    location: 'Somewhere',
    lat: 48,
    lng: 11,
    launchAltitude: 900,
    launchType: 'foot',
    remarks: 'Nice launch',
    tags: [ 'alpine' ],
    visibility: 'private'
  });
  Sinon.stub(Glider, 'findByPk').resolves({ id: 4, name: 'Wing' });
  Sinon.stub(Pilot, 'findByPk').resolves({ id: 2, userName: 'Bob' });
}


describe('anonymous public flight access', () => {
  afterEach(() => {
    Sinon.restore();
  });

  it('returns a sanitized public flight payload without a token', async () => {
    Sinon.stub(Flight, 'findOne').resolves(makeFlight());
    stubPublicRelations();

    const result = await flightHandler({ params: { flightId: 10 } });

    expect(result.error).to.equal(undefined);
    expect(result.id).to.equal(10);
    expect(result.pilotName).to.equal('Bob');
    expect(result.gliderName).to.equal('Wing');
    expect(result.siteName).to.equal('Alpha');
    expect(result.site).to.deep.equal({
      id: 3,
      name: 'Alpha',
      location: 'Somewhere',
      lat: 48,
      lng: 11,
      launchAltitude: 900,
      launchType: 'foot',
      remarks: 'Nice launch',
      tags: [ 'alpine' ],
      visibility: 'private'
    });
    expect(result.visibility).to.equal('public');
    expect(result.pilotId).to.equal(undefined);
    expect(result.gliderId).to.equal(undefined);
    expect(result.shareTokenHash).to.equal(undefined);
    expect(result.shareSelector).to.equal(undefined);
    expect(result.xcResults).to.equal(undefined);
    expect(result.igc).to.equal('IGC-CONTENT');
    expect(Pilot.findByPk.firstCall.args[1].attributes).to.deep.equal(['id', 'userName']);
  });

  it('hides non-public flights from anonymous visitors', async () => {
    Sinon.stub(Flight, 'findOne').resolves(makeFlight({ visibility: 'me' }));

    const result = await flightHandler({ params: { flightId: 10 } });

    expect(result.error.type).to.equal(errorTypes.RECORD_NOT_FOUND);
  });

  it('allows anonymous media listing without exposing pilot id or quota', async () => {
    Sinon.stub(Flight, 'findOne').resolves({
      id: 10,
      pilotId: 2,
      visibility: 'public'
    });
    Sinon.stub(Media, 'findAll').resolves([ {
      id: 5,
      pilotId: 2,
      flightId: 10,
      source: 'external',
      type: 'photo',
      externalUrl: 'https://example.com/photo.jpg',
      title: 'Photo',
      caption: 'Caption',
      sizeBytes: 0,
      see: true
    } ]);

    const result = await mediaHandler.listFlightMedia({ params: { flightId: 10 } });

    expect(result.error).to.equal(undefined);
    expect(result.quota).to.equal(null);
    expect(result.media).to.have.lengthOf(1);
    expect(result.media[0].title).to.equal('Photo');
    expect(result.media[0].pilotId).to.equal(undefined);
  });

  it('allows anonymous media metadata access for a public flight', async () => {
    const media = {
      id: 5,
      pilotId: 2,
      flightId: 10,
      source: 'upload'
    };
    Sinon.stub(Media, 'findOne').resolves(media);
    Sinon.stub(Flight, 'findOne').resolves({
      id: 10,
      pilotId: 2,
      visibility: 'public'
    });

    const result = await getAccessibleMedia(null, 5);

    expect(result).to.equal(media);
  });

  it('allows anonymous XC data access for a public flight', async () => {
    const profiles = [ { id: 'xcontest', score: 42 } ];
    Sinon.stub(Flight, 'findOne').resolves(makeFlight({
      xcResults: JSON.stringify(profiles)
    }));

    const result = await flightXcHandler({ params: { flightId: 10 } });

    expect(result).to.deep.equal({ profiles, calculating: false });
  });

  it('allows anonymous terrain data access for a public flight', async () => {
    const profile = { complete: true, maxAgl: 500 };
    Sinon.stub(Flight, 'findOne').resolves(makeFlight({
      terrainProfile: profile,
      altitudeAboveGround: 500
    }));

    const result = await flightTerrainHandler({ params: { flightId: 10 } });

    expect(result.terrainProfile).to.deep.equal(profile);
    expect(result.altitudeAboveGround).to.equal(500);
    expect(result.complete).to.equal(true);
  });

  it('serves the normal flight detail route without login or CSRF for public flights', async () => {
    Sinon.stub(Flight, 'findOne').resolves(makeFlight());
    stubPublicRelations();
    const server = await createServer({ initMedia: false });
    await server.initialize();
    try {
      const response = await server.inject({
        method: 'GET',
        url: '/api/flights/10'
      });
      expect(response.statusCode).to.equal(200);
      expect(response.result.id).to.equal(10);
      expect(response.result.pilotName).to.equal('Bob');
      expect(response.result.pilotId).to.equal(undefined);
    } finally {
      await server.stop();
    }
  });
});
