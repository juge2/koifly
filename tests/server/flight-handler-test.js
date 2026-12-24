import { expect } from 'chai';
import Sinon from 'sinon';
import flightHandler, { flightTerrainHandler } from '../../src/server/handlers/flight-handler';
import elevationService from '../../src/services/elevation-service';
import Flight from '../../src/orm/models/flights';
import igcService from '../../src/services/igc-service';


function withTimeout(promise, milliseconds) {
  return Promise.race([
    promise,
    new Promise((resolve, reject) => {
      setTimeout(() => reject(new Error('Handler blocked on terrain lookup')), milliseconds);
    })
  ]);
}


describe('flight handlers terrain lookup', () => {
  afterEach(() => {
    Sinon.restore();
  });

  it('returns flight and terrain state without waiting for elevation lookups', async () => {
    let resolveElevations;
    const pendingElevations = new Promise(resolve => {
      resolveElevations = resolve;
    });
    const flightPoints = [
      { lat: 48, lng: 11, altitude: 1000, airtimeInSeconds: 0 },
      { lat: 48.001, lng: 11.001, altitude: 1050, airtimeInSeconds: 20 },
      { lat: 48.002, lng: 11.002, altitude: 1100, airtimeInSeconds: 40 }
    ];
    Sinon.stub(igcService, 'getIgcTrackDetails').returns({ flightPoints });
    Sinon.stub(elevationService, 'getElevations').returns(pendingElevations);

    const flight = {
      id: 9901,
      pilotId: 1,
      igc: 'fake igc',
      terrainProfile: null,
      altitudeAboveGround: null,
      get() {
        return {
          id: this.id,
          pilotId: this.pilotId,
          igc: this.igc,
          terrainProfile: this.terrainProfile,
          altitudeAboveGround: this.altitudeAboveGround
        };
      }
    };
    Sinon.stub(Flight, 'findOne').resolves(flight);

    const request = {
      auth: { credentials: { userId: 1 } },
      params: { flightId: 9901 }
    };

    const flightResponse = await withTimeout(flightHandler(request), 300);
    expect(flightResponse.id).to.equal(9901);

    const terrainResponse = await withTimeout(flightTerrainHandler(request), 300);
    expect(terrainResponse.terrainProfile).to.equal(null);
    expect(terrainResponse.altitudeAboveGround).to.equal(null);
    expect(terrainResponse.complete).to.equal(false);
    expect(terrainResponse.progress).to.equal(null);

    resolveElevations([null, null, null]);
    await new Promise(resolve => setTimeout(resolve, 20));
  });
});
