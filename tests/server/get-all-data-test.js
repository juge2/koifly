/* eslint-disable no-unused-expressions */
import { expect } from 'chai';
import Sequelize from 'sequelize';
import Sinon from 'sinon';
import getAllData from '../../src/server/helpers/get-all-data';
import Flight from '../../src/orm/models/flights';
import Glider from '../../src/orm/models/gliders';
import GliderInspection from '../../src/orm/models/glider-inspections';
import GroupMember from '../../src/orm/models/group-members';
import Media from '../../src/orm/models/media';
import Pilot from '../../src/orm/models/pilots';
import Site from '../../src/orm/models/sites';


describe('getAllData', () => {
  afterEach(() => {
    Sinon.restore();
  });

  it('returns deletions and recomputes pilot totals on incremental loads', async () => {
    const pilot = {
      id: 1,
      userName: 'Alice',
      email: 'alice@example.com',
      initialFlightNum: 5,
      initialAirtime: 90,
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      get(key) {
        return this[key];
      }
    };

    const ownFlights = [
      {
        id: 10,
        pilotId: 1,
        date: '2026-05-01',
        airtime: 60,
        siteId: 3,
        gliderId: 4,
        see: true,
        updatedAt: '2026-03-02T10:00:00.000Z'
      },
      {
        id: 11,
        pilotId: 1,
        see: false,
        updatedAt: '2026-03-05T10:00:00.000Z'
      }
    ];
    const sites = [
      {
        id: 3,
        name: 'Home site',
        see: true,
        updatedAt: '2026-02-01T10:00:00.000Z'
      },
      {
        id: 7,
        see: false,
        updatedAt: '2026-02-02T10:00:00.000Z'
      },
      {
        id: 8,
        pilotId: 2,
        visibility: 'private',
        see: true,
        updatedAt: '2026-02-02T11:00:00.000Z'
      }
    ];
    const ownGliders = [
      {
        id: 4,
        pilotId: 1,
        name: 'Own glider',
        see: true,
        updatedAt: '2026-02-03T10:00:00.000Z'
      }
    ];
    const scopeStub = Sinon.stub(Flight, 'scope').throws(new Error('incremental loads must not use scopes'));
    Sinon.stub(Site, 'scope').throws(new Error('incremental loads must not use scopes'));
    Sinon.stub(Glider, 'scope').throws(new Error('incremental loads must not use scopes'));
    Sinon.stub(Site, 'findAll').resolves(sites);
    Sinon.stub(GliderInspection, 'findAll').resolves([]);
    Sinon.stub(Media, 'findAll').resolves([]);
    Sinon.stub(GroupMember, 'findAll').resolves([]);
    Sinon.stub(Pilot, 'findAll').resolves([]);

    const flightFindAll = Sinon.stub(Flight, 'findAll').callsFake(options => {
      if (Array.isArray(options.attributes) && options.attributes.indexOf('notes') !== -1) {
        return Promise.resolve([]);
      }
      return Promise.resolve(ownFlights);
    });
    Sinon.stub(Glider, 'findAll').resolves(ownGliders);

    const countStub = Sinon.stub(Flight, 'count').callsFake(options => {
      if (options.distinct) {
        return Promise.resolve(options.col === 'siteId' ? 2 : 1);
      }
      if (options.where && options.where.date) {
        return Promise.resolve(1);
      }
      return Promise.resolve(3);
    });
    const sumStub = Sinon.stub(Flight, 'sum').resolves(180);
    const maxStub = Sinon.stub(Flight, 'max').resolves('2026-06-01');

    const result = await getAllData(pilot, '2026-03-01T10:00:00.000Z');

    expect(scopeStub.notCalled).to.equal(true);
    const ownQuery = flightFindAll.getCalls()
      .find(call => call.args[0].where && call.args[0].where.pilotId === 1 &&
        call.args[0].where.updatedAt);
    expect(ownQuery).to.be.ok;
    expect(ownQuery.args[0].where.updatedAt[Sequelize.Op.gt].toISOString())
      .to.equal('2026-03-01T10:00:00.000Z');
    expect(ownQuery.args[0].attributes.exclude).to.include('igc');
    expect(ownQuery.args[0].attributes.exclude).to.include('terrainProfile');
    expect(ownQuery.args[0].attributes.exclude).to.include('xcResults');

    expect(result.flights.map(flight => flight.id)).to.deep.equal([10, 11]);
    expect(result.flights.find(flight => flight.id === 10).pilotName).to.equal('Alice');
    expect(result.flights.find(flight => flight.id === 11)).to.deep.equal({
      id: 11,
      see: false,
      updatedAt: '2026-03-05T10:00:00.000Z'
    });
    expect(result.sites.find(site => site.id === 7)).to.deep.equal({
      id: 7,
      see: false,
      updatedAt: '2026-02-02T10:00:00.000Z'
    });
    expect(result.sites.find(site => site.id === 8)).to.deep.equal({
      id: 8,
      see: false,
      updatedAt: '2026-02-02T11:00:00.000Z'
    });
    expect(result.gliders.map(glider => glider.id)).to.deep.equal([ 4 ]);

    expect(result.flightStats).to.deep.equal({
      totalCount: 3,
      totalAirtime: 180,
      thisYearCount: 1,
      siteCount: 2,
      gliderCount: 1,
      lastFlightDate: '2026-06-01'
    });
    expect(result.pilot.flightNumTotal).to.equal(8);
    expect(result.pilot.flightNumThisYear).to.equal(1);
    expect(result.pilot.airtimeTotal).to.equal(270);
    expect(result.pilot.siteNum).to.equal(2);
    expect(result.pilot.gliderNum).to.equal(1);
    expect(result.pilot.daysSinceLastFlight).to.be.a('number');
    expect(result.siteStats).to.deep.equal([
      {
        id: 3,
        see: true,
        pilotNames: [ 'Alice' ],
        startCountAll: 1,
        startCountMy: 1,
        updatedAt: '2026-03-02T10:00:00.000Z'
      }
    ]);
    expect(result.lastModified).to.be.instanceOf(Date);
    expect(result.lastModified.toISOString()).to.equal('2026-03-05T10:00:00.000Z');

    expect(countStub.callCount).to.equal(4);
    expect(sumStub.calledOnce).to.equal(true);
    expect(maxStub.calledOnce).to.equal(true);
  });
});
