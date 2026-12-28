import { expect } from 'chai';
import Sinon from 'sinon';
import sharedFlightsHandler from '../../src/server/handlers/shared-flights-handler';
import errorTypes from '../../src/errors/error-types';
import Flight from '../../src/orm/models/flights';
import FlightGroup from '../../src/orm/models/flight-groups';
import Glider from '../../src/orm/models/gliders';
import GroupMember from '../../src/orm/models/group-members';
import Media from '../../src/orm/models/media';
import Pilot from '../../src/orm/models/pilots';
import Site from '../../src/orm/models/sites';


function request(query) {
  return {
    auth: { credentials: { userId: 1 } },
    query
  };
}


function stubFlightList(rows) {
  Sinon.stub(Media, 'findAll').resolves([]);
  return Sinon.stub(Flight, 'findAll').callsFake(options => {
    if (Array.isArray(options.attributes)) {
      return Promise.resolve([]);
    }
    return Promise.resolve(rows);
  });
}


function stubRelatedData() {
  Sinon.stub(Pilot, 'findAll').resolves([
    { id: 1, userName: 'Alice', email: 'alice@example.com' },
    { id: 2, userName: 'Bob', email: 'bob@example.com' },
    { id: 3, userName: null, email: 'carol@example.com' }
  ]);
  Sinon.stub(Site, 'findAll').resolves([
    {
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
    }
  ]);
  Sinon.stub(Glider, 'findAll').resolves([
    { id: 4, name: 'Wing' }
  ]);
}


function sampleRows() {
  return [
    {
      id: 10,
      pilotId: 2,
      siteId: 3,
      gliderId: 4,
      date: '2026-01-02',
      airtime: 60,
      visibility: 'groups',
      see: true,
      igc: 'secret igc',
      shareTokenHash: 'secret hash'
    },
    {
      id: 11,
      pilotId: 3,
      siteId: null,
      gliderId: null,
      date: '2026-01-01',
      airtime: 30,
      visibility: 'groups',
      see: true
    },
    {
      id: 12,
      pilotId: 1,
      siteId: null,
      gliderId: null,
      date: '2025-12-31',
      airtime: 20,
      visibility: 'groups',
      see: true
    }
  ];
}


describe('shared flights handler', () => {
  afterEach(() => {
    Sinon.restore();
  });

  it('rejects an invalid scope', async () => {
    const result = await sharedFlightsHandler(request({ scope: 'everyone' }));

    expect(result.error.type).to.equal(errorTypes.BAD_REQUEST);
  });

  it('loads group-shared flights including own flights with safe summaries', async () => {
    Sinon.stub(GroupMember, 'findAll').resolves([ { groupId: 5 } ]);
    const linksStub = Sinon.stub(FlightGroup, 'findAll').resolves([
      { flightId: 10, groupId: 5 },
      { flightId: 11, groupId: 5 },
      { flightId: 12, groupId: 5 }
    ]);
    const flightFindStub = stubFlightList(sampleRows());
    stubRelatedData();

    const result = await sharedFlightsHandler(request({ scope: 'groups' }));

    expect(result.error).to.equal(undefined);
    expect(linksStub.firstCall.args[0].where.groupId[Object.getOwnPropertySymbols(linksStub.firstCall.args[0].where.groupId)[0]])
      .to.deep.equal([ 5 ]);
    const flightWhere = flightFindStub.firstCall.args[0].where;
    expect(flightWhere.visibility).to.equal('groups');
    expect(flightWhere.see).to.equal(true);
    expect(flightWhere.pilotId).to.equal(undefined);
    expect(flightWhere.id[Object.getOwnPropertySymbols(flightWhere.id)[0]])
      .to.deep.equal([10, 11, 12]);

    expect(result.flights).to.have.lengthOf(3);
    const first = result.flights[0];
    expect(first.pilotName).to.equal('Bob');
    expect(first.siteName).to.equal('Alpha');
    expect(first.site).to.deep.equal({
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
    expect(first.gliderName).to.equal('Wing');
    expect(first.visibility).to.equal('groups');
    expect(first.groupIds).to.deep.equal([ 5 ]);
    expect(first.gliderId).to.equal(undefined);
    expect(first.igc).to.equal(undefined);
    expect(first.shareTokenHash).to.equal(undefined);
    expect(first.mediaCount).to.equal(0);

    const second = result.flights[1];
    expect(second.pilotName).to.equal('carol@example.com');
    expect(second.siteName).to.equal(null);
    expect(second.gliderName).to.equal(null);

    const own = result.flights[2];
    expect(own.pilotName).to.equal('Alice');
    expect(own.groupIds).to.deep.equal([ 5 ]);
  });

  it('applies group and pilot filters for group-shared flights', async () => {
    Sinon.stub(GroupMember, 'findAll').resolves([{ groupId: 5 }, { groupId: 6 }]);
    Sinon.stub(FlightGroup, 'findAll').resolves([
      { flightId: 10, groupId: 5 }
    ]);
    const flightFindStub = stubFlightList([ sampleRows()[0] ]);
    stubRelatedData();

    const result = await sharedFlightsHandler(request({
      scope: 'groups',
      groupId: 5,
      pilotId: 2
    }));

    expect(result.error).to.equal(undefined);
    const flightWhere = flightFindStub.firstCall.args[0].where;
    expect(flightWhere.pilotId).to.equal(2);
    expect(result.flights[0].groupIds).to.deep.equal([ 5 ]);
  });

  it('returns no group flights when the requested group is not a membership', async () => {
    Sinon.stub(GroupMember, 'findAll').resolves([ { groupId: 5 } ]);
    const linkStub = Sinon.stub(FlightGroup, 'findAll');
    const flightFindStub = Sinon.stub(Flight, 'findAll');

    const result = await sharedFlightsHandler(request({
      scope: 'groups',
      groupId: 6
    }));

    expect(result).to.deep.equal({ flights: [] });
    expect(linkStub.called).to.equal(false);
    expect(flightFindStub.called).to.equal(false);
  });

  it('loads public flights with optional pilot filtering', async () => {
    const rows = [ Object.assign({}, sampleRows()[0], {
      id: 20,
      pilotId: 3,
      visibility: 'public'
    }) ];
    const flightFindStub = stubFlightList(rows);
    stubRelatedData();

    const result = await sharedFlightsHandler(request({
      scope: 'public',
      pilotId: 3
    }));

    expect(result.error).to.equal(undefined);
    const flightWhere = flightFindStub.firstCall.args[0].where;
    expect(flightWhere.visibility).to.equal('public');
    expect(flightWhere.pilotId).to.equal(3);
    expect(result.flights[0].visibility).to.equal('public');
    expect(result.flights[0].pilotName).to.equal('carol@example.com');
    expect(result.flights[0].siteName).to.equal('Alpha');
  });

  it('includes the requesting pilot own public flights without a pilot filter', async () => {
    const ownPublicFlight = Object.assign({}, sampleRows()[2], {
      id: 30,
      pilotId: 1,
      visibility: 'public'
    });
    const flightFindStub = stubFlightList([ ownPublicFlight ]);
    stubRelatedData();

    const result = await sharedFlightsHandler(request({ scope: 'public' }));

    expect(result.error).to.equal(undefined);
    expect(flightFindStub.firstCall.args[0].where.pilotId).to.equal(undefined);
    expect(result.flights).to.have.lengthOf(1);
    expect(result.flights[0].id).to.equal(30);
    expect(result.flights[0].pilotName).to.equal('Alice');
  });
});
