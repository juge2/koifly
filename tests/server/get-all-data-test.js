/* eslint-disable no-unused-expressions */
import { expect } from 'chai';
import Sequelize from 'sequelize';
import Sinon from 'sinon';
import getAllData from '../../src/server/helpers/get-all-data';
import Buddy from '../../src/orm/models/buddies';
import Flight from '../../src/orm/models/flights';
import Glider from '../../src/orm/models/gliders';
import GliderInspection from '../../src/orm/models/glider-inspections';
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
    const buddyFlights = [
      {
        id: 20,
        pilotId: 2,
        date: '2026-04-01',
        airtime: 45,
        siteId: 3,
        gliderId: 5,
        see: true,
        updatedAt: '2026-03-03T10:00:00.000Z'
      },
      {
        id: 21,
        pilotId: 2,
        see: false,
        updatedAt: '2026-03-04T10:00:00.000Z'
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
    const buddyGliders = [
      {
        id: 5,
        pilotId: 2,
        name: 'Buddy glider',
        see: true,
        updatedAt: '2026-02-04T10:00:00.000Z'
      },
      {
        id: 6,
        pilotId: 2,
        see: false,
        updatedAt: '2026-02-05T10:00:00.000Z'
      }
    ];

    const buddy = {
      id: 30,
      requesterId: 1,
      addresseeId: 2,
      status: 'accepted',
      createdAt: '2026-01-10T10:00:00.000Z',
      updatedAt: '2026-01-11T10:00:00.000Z',
      Addressee: { id: 2, userName: 'Bob', email: 'bob@example.com' }
    };

    const scopeStub = Sinon.stub(Flight, 'scope').throws(new Error('incremental loads must not use scopes'));
    Sinon.stub(Site, 'scope').throws(new Error('incremental loads must not use scopes'));
    Sinon.stub(Glider, 'scope').throws(new Error('incremental loads must not use scopes'));
    Sinon.stub(Buddy, 'findAll').resolves([ buddy ]);
    Sinon.stub(Site, 'findAll').resolves(sites);
    Sinon.stub(GliderInspection, 'findAll').resolves([]);
    Sinon.stub(Media, 'findAll').resolves([]);
    Sinon.stub(Pilot, 'findAll').resolves([]);

    const flightFindAll = Sinon.stub(Flight, 'findAll').callsFake(options => {
      if (Array.isArray(options.attributes) && options.attributes.indexOf('notes') !== -1) {
        return Promise.resolve([]);
      }
      const pilotIdWhere = options.where && options.where.pilotId;
      if (pilotIdWhere && typeof pilotIdWhere === 'object' &&
        pilotIdWhere[Sequelize.Op.in]
      ) {
        return Promise.resolve(buddyFlights);
      }
      return Promise.resolve(ownFlights);
    });
    Sinon.stub(Glider, 'findAll').callsFake(options => {
      const pilotIdWhere = options.where && options.where.pilotId;
      if (pilotIdWhere && typeof pilotIdWhere === 'object' &&
        pilotIdWhere[Sequelize.Op.in]
      ) {
        return Promise.resolve(buddyGliders);
      }
      return Promise.resolve(ownGliders);
    });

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

    expect(result.flights.map(flight => flight.id)).to.deep.equal([10, 11, 20, 21]);
    expect(result.flights.find(flight => flight.id === 10).pilotName).to.equal('Alice');
    expect(result.flights.find(flight => flight.id === 11)).to.deep.equal({
      id: 11,
      see: false,
      updatedAt: '2026-03-05T10:00:00.000Z'
    });
    expect(result.flights.find(flight => flight.id === 20).pilotName).to.equal('Bob');
    expect(result.flights.find(flight => flight.id === 21).see).to.equal(false);
    expect(result.flights.find(flight => flight.id === 21).pilotName).to.equal(undefined);

    expect(result.sites.find(site => site.id === 7)).to.deep.equal({
      id: 7,
      see: false,
      updatedAt: '2026-02-02T10:00:00.000Z'
    });
    expect(result.gliders.find(glider => glider.id === 5).pilotName).to.equal('Bob');
    expect(result.gliders.find(glider => glider.id === 6).see).to.equal(false);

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
    expect(result.lastModified).to.be.instanceOf(Date);
    expect(result.lastModified.toISOString()).to.equal('2026-03-05T10:00:00.000Z');

    expect(countStub.callCount).to.equal(4);
    expect(sumStub.calledOnce).to.equal(true);
    expect(maxStub.calledOnce).to.equal(true);
  });
});
