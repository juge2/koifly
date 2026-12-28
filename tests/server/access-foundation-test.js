import { expect } from 'chai';
import Sinon from 'sinon';
import Sequelize from 'sequelize';
import getAccessibleFlight, { getPublicSharedFlight } from '../../src/server/helpers/get-accessible-flight';
import {
  createAccessToken,
  decryptAccessToken,
  encryptAccessToken,
  verifyAccessToken
} from '../../src/server/helpers/access-tokens';
import { canDeleteSite, canEditSite, canViewSite, getVisibleSiteWhere } from '../../src/server/helpers/site-access';
import queryHandler from '../../src/server/handlers/query-handler';
import * as getAllDataModule from '../../src/server/helpers/get-all-data';
import errorTypes from '../../src/errors/error-types';
import db from '../../src/orm/sequelize-db';
import Flight from '../../src/orm/models/flights';
import FlightGroup from '../../src/orm/models/flight-groups';
import GroupMember from '../../src/orm/models/group-members';
import Pilot from '../../src/orm/models/pilots';
import Site from '../../src/orm/models/sites';


function saveSiteRequest(data) {
  return {
    method: 'post',
    auth: { credentials: { userId: 1 } },
    payload: {
      pilotId: 1,
      dataType: 'site',
      data,
      lastModified: null
    }
  };
}


describe('access token helper', () => {
  it('creates selector/verifier tokens and verifies only the matching verifier', async () => {
    const { selector, verifier, tokenHash } = await createAccessToken();

    expect(selector).to.be.a('string');
    expect(verifier).to.be.a('string');
    expect(tokenHash).to.not.equal(verifier);
    expect(await verifyAccessToken(verifier, tokenHash)).to.equal(true);
    expect(await verifyAccessToken('wrong-verifier', tokenHash)).to.equal(false);
    expect(await verifyAccessToken(null, tokenHash)).to.equal(false);
  });

  it('encrypts and decrypts reusable link verifiers', () => {
    const encrypted = encryptAccessToken('secret-verifier');

    expect(encrypted).to.be.a('string');
    expect(encrypted).to.not.contain('secret-verifier');
    expect(decryptAccessToken(encrypted)).to.equal('secret-verifier');
    expect(decryptAccessToken('not-encrypted')).to.equal(null);
    expect(decryptAccessToken(null)).to.equal(null);
  });
});


describe('flight access foundation', () => {
  afterEach(() => {
    Sinon.restore();
  });

  it('lets the owner access a private flight', async () => {
    const flight = { id: 10, pilotId: 1, visibility: 'me' };
    const findStub = Sinon.stub(Flight, 'findOne').resolves(flight);
    const memberStub = Sinon.stub(GroupMember, 'findAll').resolves([]);

    const result = await getAccessibleFlight(1, 10);

    expect(result).to.equal(flight);
    expect(findStub.firstCall.args[0].where).to.deep.equal({ id: 10, see: true });
    expect(memberStub.called).to.equal(false);
  });

  it('hides private flights from other pilots', async () => {
    Sinon.stub(Flight, 'findOne').resolves({ id: 10, pilotId: 2, visibility: 'me' });

    let error;
    try {
      await getAccessibleFlight(1, 10);
    } catch (e) {
      error = e;
    }

    expect(error).to.be.an('object');
    expect(error.type).to.equal(errorTypes.RECORD_NOT_FOUND);
  });

  it('allows members of a selected group to access a group flight', async () => {
    const flight = { id: 10, pilotId: 2, visibility: 'groups' };
    Sinon.stub(Flight, 'findOne').resolves(flight);
    const memberStub = Sinon.stub(GroupMember, 'findAll').resolves([ { groupId: 5 } ]);
    const linkStub = Sinon.stub(FlightGroup, 'findOne').resolves({ id: 1 });

    const result = await getAccessibleFlight(1, 10);

    expect(result).to.equal(flight);
    expect(memberStub.firstCall.args[0].where).to.deep.equal({ pilotId: 1 });
    expect(linkStub.firstCall.args[0].where.flightId).to.equal(10);
    expect(linkStub.firstCall.args[0].where.groupId[Sequelize.Op.in]).to.deep.equal([ 5 ]);
  });

  it('hides group flights when the pilot is not a group member or the group is not selected', async () => {
    Sinon.stub(Flight, 'findOne').resolves({ id: 10, pilotId: 2, visibility: 'groups' });
    Sinon.stub(GroupMember, 'findAll').resolves([]);
    const linkStub = Sinon.stub(FlightGroup, 'findOne').resolves(null);

    let error;
    try {
      await getAccessibleFlight(1, 10);
    } catch (e) {
      error = e;
    }

    expect(error.type).to.equal(errorTypes.RECORD_NOT_FOUND);
    expect(linkStub.called).to.equal(false);

    Sinon.restore();
    Sinon.stub(Flight, 'findOne').resolves({ id: 10, pilotId: 2, visibility: 'groups' });
    Sinon.stub(GroupMember, 'findAll').resolves([ { groupId: 5 } ]);
    Sinon.stub(FlightGroup, 'findOne').resolves(null);

    error = null;
    try {
      await getAccessibleFlight(1, 10);
    } catch (e) {
      error = e;
    }

    expect(error.type).to.equal(errorTypes.RECORD_NOT_FOUND);
  });

  it('allows anonymous public flight access only with a valid share verifier', async () => {
    const { selector, verifier, tokenHash } = await createAccessToken();
    Sinon.stub(Flight, 'findOne').resolves({
      id: 10,
      pilotId: 2,
      visibility: 'public',
      shareSelector: selector,
      shareTokenHash: tokenHash
    });

    const result = await getAccessibleFlight(null, 10, {
      shareSelector: selector,
      shareVerifier: verifier
    });
    expect(result.id).to.equal(10);

    let error;
    try {
      await getAccessibleFlight(null, 10, { shareVerifier: 'invalid' });
    } catch (e) {
      error = e;
    }
    expect(error.type).to.equal(errorTypes.RECORD_NOT_FOUND);
  });

  it('allows authenticated pilots to open public flights discovered in shared lists', async () => {
    Sinon.stub(Flight, 'findOne').resolves({
      id: 10,
      pilotId: 2,
      visibility: 'public'
    });

    const result = await getAccessibleFlight(1, 10);

    expect(result.id).to.equal(10);
  });

  it('loads a public flight by selector and verifier without exposing the hash', async () => {
    const { selector, verifier, tokenHash } = await createAccessToken();
    const flight = {
      id: 10,
      pilotId: 2,
      visibility: 'public',
      shareSelector: selector,
      shareTokenHash: tokenHash,
      dataValues: { shareTokenHash: tokenHash }
    };
    const findStub = Sinon.stub(Flight, 'findOne').resolves(flight);

    const result = await getPublicSharedFlight(selector, verifier, {
      attributes: ['date', 'airtime']
    });

    expect(result).to.equal(flight);
    expect(findStub.firstCall.args[0].where).to.deep.equal({
      shareSelector: selector,
      visibility: 'public',
      see: true
    });
    expect(flight.dataValues.shareTokenHash).to.equal(undefined);

    let error;
    try {
      await getPublicSharedFlight(selector, 'invalid');
    } catch (e) {
      error = e;
    }
    expect(error.type).to.equal(errorTypes.RECORD_NOT_FOUND);
  });
});


describe('site visibility access rules', () => {
  afterEach(() => {
    Sinon.restore();
  });

  it('allows any registered pilot to view, edit and delete public sites', () => {
    const publicSite = { id: 4, pilotId: 2, visibility: 'public', see: true };

    expect(canViewSite(publicSite, 1)).to.equal(true);
    expect(canEditSite(publicSite, 1)).to.equal(true);
    expect(canDeleteSite(publicSite, 1)).to.equal(true);
  });

  it('restricts private sites to their owner', () => {
    const privateSite = { id: 4, pilotId: 2, visibility: 'private', see: true };

    expect(canViewSite(privateSite, 1)).to.equal(false);
    expect(canEditSite(privateSite, 1)).to.equal(false);
    expect(canDeleteSite(privateSite, 1)).to.equal(false);
    expect(canViewSite(privateSite, 2)).to.equal(true);
    expect(canEditSite(privateSite, 2)).to.equal(true);
    expect(canDeleteSite(privateSite, 2)).to.equal(true);
  });

  it('builds a visible-site where clause for public and own private sites', () => {
    const where = getVisibleSiteWhere(7);

    expect(where[Sequelize.Op.or]).to.deep.equal([
      { visibility: 'public' },
      { pilotId: 7 }
    ]);
  });

  it('allows a non-owner to edit a public site and change its visibility', async () => {
    const site = {
      id: 4,
      pilotId: 2,
      visibility: 'public',
      launchType: 'foot',
      see: true
    };
    site.update = Sinon.stub().callsFake(values => {
      Object.assign(site, values);
      return Promise.resolve(site);
    });
    Sinon.stub(Pilot, 'findByPk').resolves({ id: 1 });
    Sinon.stub(Site, 'findOne').resolves(site);
    Sinon.stub(db, 'transaction').callsFake(callback => Promise.resolve(callback('tx')));
    Sinon.stub(getAllDataModule, 'default').resolves({});

    const result = await queryHandler(saveSiteRequest({
      id: 4,
      name: 'Updated site',
      location: '',
      launchAltitude: 0,
      lat: null,
      lng: null,
      remarks: '',
      tags: [],
      launchType: 'foot',
      visibility: 'private'
    }));

    expect(result.error).to.equal(undefined);
    expect(site.update.calledOnce).to.equal(true);
    expect(site.update.firstCall.args[0].visibility).to.equal('private');
  });

  it('does not let a non-owner edit or delete a private site', async () => {
    const site = {
      id: 4,
      pilotId: 2,
      visibility: 'private',
      launchType: 'foot',
      see: true
    };
    site.update = Sinon.stub();
    Sinon.stub(Pilot, 'findByPk').resolves({ id: 1 });
    Sinon.stub(Site, 'findOne').resolves(site);
    Sinon.stub(db, 'transaction').callsFake(callback => Promise.resolve(callback('tx')));

    const editResult = await queryHandler(saveSiteRequest({
      id: 4,
      name: 'Hijack',
      location: '',
      launchAltitude: 0,
      lat: null,
      lng: null,
      remarks: '',
      tags: [],
      launchType: 'foot'
    }));
    expect(editResult.error.type).to.equal(errorTypes.RECORD_NOT_FOUND);

    const deleteResult = await queryHandler(saveSiteRequest({ id: 4, see: false }));
    expect(deleteResult.error.type).to.equal(errorTypes.RECORD_NOT_FOUND);
    expect(site.update.called).to.equal(false);
  });

  it('allows a non-owner to delete a public site', async () => {
    const site = {
      id: 4,
      pilotId: 2,
      visibility: 'public',
      launchType: 'foot',
      see: true
    };
    site.update = Sinon.stub().callsFake(values => {
      Object.assign(site, values);
      return Promise.resolve(site);
    });
    Sinon.stub(Pilot, 'findByPk').resolves({ id: 1 });
    Sinon.stub(Site, 'findOne').resolves(site);
    Sinon.stub(Flight, 'update').resolves([ 1 ]);
    Sinon.stub(db, 'transaction').callsFake(callback => Promise.resolve(callback('tx')));
    Sinon.stub(getAllDataModule, 'default').resolves({});

    const result = await queryHandler(saveSiteRequest({ id: 4, see: false }));

    expect(result.error).to.equal(undefined);
    expect(site.update.firstCall.args[0]).to.deep.equal({ id: 4, see: false });
    expect(Flight.update.calledOnce).to.equal(true);
  });
});
