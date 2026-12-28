import { expect } from 'chai';
import Sinon from 'sinon';
import { getSiteStats } from '../../src/server/helpers/site-stats';
import Flight from '../../src/orm/models/flights';
import FlightGroup from '../../src/orm/models/flight-groups';
import GroupMember from '../../src/orm/models/group-members';
import Pilot from '../../src/orm/models/pilots';


describe('site stats', () => {
  afterEach(() => {
    Sinon.restore();
  });

  it('counts visible starts and collects distinct pilot names per site', async () => {
    const pilot = {
      id: 1,
      userName: 'Alice',
      email: 'alice@example.com'
    };
    const memberships = Sinon.stub(GroupMember, 'findAll').resolves([
      { groupId: 5 },
      { groupId: 6 }
    ]);
    const links = Sinon.stub(FlightGroup, 'findAll').resolves([
      { flightId: 10 },
      { flightId: 11 }
    ]);
    const flightFind = Sinon.stub(Flight, 'findAll').resolves([
      { siteId: 3, pilotId: 1, updatedAt: '2026-03-02T10:00:00.000Z' },
      { siteId: 3, pilotId: 2, updatedAt: '2026-03-04T10:00:00.000Z' },
      { siteId: 3, pilotId: 2, updatedAt: '2026-03-03T10:00:00.000Z' },
      { siteId: 4, pilotId: 3, updatedAt: '2026-03-01T10:00:00.000Z' }
    ]);
    const pilotFind = Sinon.stub(Pilot, 'findAll').resolves([
      { id: 1, userName: 'Alice', email: 'alice@example.com' },
      { id: 2, userName: 'Bob', email: 'bob@example.com' },
      { id: 3, userName: null, email: 'carol@example.com' }
    ]);

    const stats = await getSiteStats(pilot);

    expect(memberships.calledOnce).to.equal(true);
    expect(links.calledOnce).to.equal(true);
    expect(pilotFind.calledOnce).to.equal(true);
    const where = flightFind.firstCall.args[0].where;
    expect(where.see).to.equal(true);
    expect(Object.getOwnPropertySymbols(where.siteId).length).to.be.greaterThan(0);
    expect(stats).to.deep.equal([
      {
        id: 3,
        see: true,
        pilotNames: ['Alice', 'Bob'],
        startCountAll: 3,
        startCountMy: 1,
        updatedAt: '2026-03-04T10:00:00.000Z'
      },
      {
        id: 4,
        see: true,
        pilotNames: [ 'carol@example.com' ],
        startCountAll: 1,
        startCountMy: 0,
        updatedAt: '2026-03-01T10:00:00.000Z'
      }
    ]);
  });

  it('only loads group flight links when the pilot belongs to groups', async () => {
    Sinon.stub(GroupMember, 'findAll').resolves([]);
    const links = Sinon.stub(FlightGroup, 'findAll').resolves([]);
    Sinon.stub(Flight, 'findAll').resolves([]);
    const pilotFind = Sinon.stub(Pilot, 'findAll').resolves([]);

    const stats = await getSiteStats({ id: 1, userName: 'Alice' });

    expect(links.notCalled).to.equal(true);
    expect(pilotFind.notCalled).to.equal(true);
    expect(stats).to.deep.equal([]);
  });
});
