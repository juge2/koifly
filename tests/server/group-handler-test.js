import { expect } from 'chai';
import Sinon from 'sinon';
import Sequelize from 'sequelize';
import groupHandler from '../../src/server/handlers/group-handler';
import * as accessTokens from '../../src/server/helpers/access-tokens';
import * as sendMailModule from '../../src/server/helpers/send-mail';
import emailMessageTemplates from '../../src/constants/email-message-templates';
import errorTypes from '../../src/errors/error-types';
import db from '../../src/orm/sequelize-db';
import Flight from '../../src/orm/models/flights';
import FlightGroup from '../../src/orm/models/flight-groups';
import Group from '../../src/orm/models/groups';
import GroupInvitation from '../../src/orm/models/group-invitations';
import GroupMember from '../../src/orm/models/group-members';
import Pilot from '../../src/orm/models/pilots';


function request(action, payload = {}, query = {}) {
  return {
    auth: { credentials: { userId: 1 } },
    params: { action },
    payload,
    query
  };
}


function stubEmptySnapshot() {
  Sinon.stub(GroupMember, 'findAll').resolves([]);
  Sinon.stub(GroupInvitation, 'findAll').resolves([]);
}


function invitationRecord(overrides = {}) {
  const invitation = Object.assign({
    id: 9,
    groupId: 5,
    type: 'email',
    email: 'alice@example.com',
    status: 'pending',
    selector: 'sel1',
    tokenHash: 'hash1',
    expiresAt: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z')
  }, overrides);
  invitation.update = Sinon.stub().callsFake(changes => {
    Object.assign(invitation, changes);
    return Promise.resolve(invitation);
  });
  invitation.destroy = Sinon.stub().resolves();
  return invitation;
}


function membershipRecord(overrides = {}) {
  const membership = Object.assign({
    id: 30,
    groupId: 5,
    pilotId: 1,
    role: 'admin'
  }, overrides);
  membership.update = Sinon.stub().callsFake(changes => {
    Object.assign(membership, changes);
    return Promise.resolve(membership);
  });
  membership.destroy = Sinon.stub().resolves();
  return membership;
}


describe('group handler', () => {
  afterEach(() => {
    Sinon.restore();
  });

  it('lists groups with roles/member counts and pending invitations', async () => {
    Sinon.stub(Pilot, 'findByPk').resolves({ id: 1, email: 'alice@example.com' });
    Sinon.stub(GroupMember, 'findAll').callsFake(options => {
      if (options.where && options.where.pilotId === 1) {
        return Promise.resolve([ {
          groupId: 5,
          role: 'admin',
          Group: {
            id: 5,
            name: 'Club',
            description: 'Club description',
            createdAt: '2026-01-01',
            updatedAt: '2026-01-02'
          }
        } ]);
      }
      return Promise.resolve([{ groupId: 5 }, { groupId: 5 }, { groupId: 5 }]);
    });
    Sinon.stub(GroupInvitation, 'findAll').resolves([ {
      id: 9,
      Group: { id: 6, name: 'Friends', description: '' },
      Inviter: { id: 2, userName: 'Bob', email: 'bob@example.com' },
      createdAt: '2026-02-01T00:00:00.000Z',
      expiresAt: null
    } ]);

    const result = await groupHandler(request('list'));

    expect(result.error).to.equal(undefined);
    expect(result.groups).to.deep.equal([ {
      id: 5,
      name: 'Club',
      description: 'Club description',
      role: 'admin',
      memberCount: 3,
      createdAt: '2026-01-01',
      updatedAt: '2026-01-02'
    } ]);
    expect(result.pendingInvitations).to.deep.equal([ {
      id: 9,
      group: { id: 6, name: 'Friends', description: '' },
      inviter: { id: 2, userName: 'Bob', email: 'bob@example.com' },
      createdAt: '2026-02-01T00:00:00.000Z',
      expiresAt: null
    } ]);
  });

  it('creates a group and makes the creator an admin', async () => {
    const createdGroup = {
      id: 5,
      name: 'Club',
      description: 'Description',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01'
    };
    Sinon.stub(db, 'transaction').callsFake(callback => Promise.resolve(callback('tx')));
    const groupCreate = Sinon.stub(Group, 'create').resolves(createdGroup);
    const memberCreate = Sinon.stub(GroupMember, 'create').resolves({ id: 1 });
    Sinon.stub(Pilot, 'findByPk').resolves({ id: 1, email: 'alice@example.com' });
    stubEmptySnapshot();

    const result = await groupHandler(request('create', {
      name: '  Club ',
      description: ' Description '
    }));

    expect(result.error).to.equal(undefined);
    expect(groupCreate.firstCall.args[0]).to.deep.equal({
      name: 'Club',
      description: 'Description'
    });
    expect(memberCreate.firstCall.args[0]).to.deep.include({
      groupId: 5,
      pilotId: 1,
      role: 'admin'
    });
    expect(memberCreate.firstCall.args[1]).to.deep.equal({ transaction: 'tx' });
    expect(result.group.name).to.equal('Club');
    expect(result.group.role).to.equal('admin');
  });

  it('does not allow a non-admin member to update a group', async () => {
    const findGroup = Sinon.stub(Group, 'findByPk');
    Sinon.stub(GroupMember, 'findOne').resolves(membershipRecord({ role: 'member' }));

    const result = await groupHandler(request('update', {
      groupId: 5,
      name: 'Renamed'
    }));

    expect(result.error.type).to.equal(errorTypes.RECORD_NOT_FOUND);
    expect(findGroup.called).to.equal(false);
  });

  it('sends an email invitation with signup context for unknown pilots', async () => {
    const createdInvitation = invitationRecord({ id: 11, email: 'new@example.com' });
    Sinon.stub(accessTokens, 'createAccessToken').resolves({
      selector: 'sel1',
      verifier: 'ver1',
      tokenHash: 'hash1'
    });
    const sendMail = Sinon.stub(sendMailModule, 'default').resolves();
    Sinon.stub(GroupMember, 'findOne').resolves(membershipRecord());
    Sinon.stub(Group, 'findByPk').resolves({ id: 5, name: 'Club', description: '' });
    Sinon.stub(Pilot, 'findByPk').resolves({
      id: 1,
      email: 'alice@example.com',
      userName: 'Alice'
    });
    Sinon.stub(Pilot, 'findOne').resolves(null);
    const invitationFind = Sinon.stub(GroupInvitation, 'findOne').resolves(null);
    Sinon.stub(GroupInvitation, 'create').resolves(createdInvitation);
    stubEmptySnapshot();

    const result = await groupHandler(request('invite/email', {
      groupId: 5,
      email: 'New@Example.com'
    }));

    expect(result.error).to.equal(undefined);
    expect(invitationFind.calledOnce).to.equal(true);
    expect(sendMail.calledOnce).to.equal(true);
    expect(sendMail.firstCall.args[0]).to.equal('new@example.com');
    expect(sendMail.firstCall.args[1]).to.equal(emailMessageTemplates.GROUP_INVITATION_SIGNUP);
    expect(sendMail.firstCall.args[2].groupName).to.equal('Club');
    expect(sendMail.firstCall.args[2].inviterName).to.equal('Alice');
    expect(sendMail.firstCall.args[2].url)
      .to.contain('/groups/invite/sel1/ver1?signup=1');
    expect(result.emailSent).to.equal(true);
  });

  it('reports email delivery failure without losing the invitation', async () => {
    const createdInvitation = invitationRecord({ id: 11, email: 'bob@example.com' });
    Sinon.stub(accessTokens, 'createAccessToken').resolves({
      selector: 'sel1',
      verifier: 'ver1',
      tokenHash: 'hash1'
    });
    Sinon.stub(sendMailModule, 'default').rejects(new Error('SMTP down'));
    Sinon.stub(console, 'error');
    Sinon.stub(GroupMember, 'findOne').callsFake(options => {
      if (options.where && options.where.pilotId === 1) {
        return Promise.resolve(membershipRecord());
      }
      return Promise.resolve(null);
    });
    Sinon.stub(Group, 'findByPk').resolves({ id: 5, name: 'Club', description: '' });
    Sinon.stub(Pilot, 'findByPk').resolves({
      id: 1,
      email: 'alice@example.com',
      userName: 'Alice'
    });
    Sinon.stub(Pilot, 'findOne').resolves({ id: 2, email: 'bob@example.com' });
    Sinon.stub(GroupInvitation, 'findOne').resolves(null);
    Sinon.stub(GroupInvitation, 'create').resolves(createdInvitation);
    stubEmptySnapshot();

    const result = await groupHandler(request('invite/email', {
      groupId: 5,
      email: 'bob@example.com'
    }));

    expect(result.error).to.equal(undefined);
    expect(result.emailSent).to.equal(false);
    expect(result.invitation.id).to.equal(11);
  });

  it('creates and revokes reusable invite links', async () => {
    Sinon.stub(accessTokens, 'createAccessToken').resolves({
      selector: 'linkSel',
      verifier: 'linkVer',
      tokenHash: 'hash'
    });
    const invitation = invitationRecord({
      id: 12,
      type: 'link',
      email: null,
      selector: 'linkSel'
    });
    Sinon.stub(GroupMember, 'findOne').resolves(membershipRecord());
    Sinon.stub(Pilot, 'findByPk').resolves({ id: 1, email: 'alice@example.com' });
    Sinon.stub(GroupInvitation, 'create').callsFake(values => {
      Object.assign(invitation, values);
      return Promise.resolve(invitation);
    });
    const findInvitation = Sinon.stub(GroupInvitation, 'findByPk').resolves(invitation);
    stubEmptySnapshot();

    const created = await groupHandler(request('invite/link/create', {
      groupId: 5,
      expiresInDays: 7
    }));

    expect(created.error).to.equal(undefined);
    expect(created.invitation.url).to.contain('/groups/invite/linkSel/linkVer');
    expect(created.invitation.tokenHash).to.equal(undefined);
    expect(created.invitation.expiresAt).to.be.instanceOf(Date);

    const revoked = await groupHandler(request('invite/revoke', { invitationId: 12 }));

    expect(revoked.error).to.equal(undefined);
    expect(findInvitation.calledOnce).to.equal(true);
    expect(invitation.update.firstCall.args[0]).to.deep.equal({ status: 'revoked' });
  });

  it('returns saved direct invite link URLs to group admins', async () => {
    Sinon.stub(GroupMember, 'findOne').resolves(membershipRecord({
      Group: {
        id: 5,
        name: 'Club',
        description: '',
        createdAt: '2026-01-01',
        updatedAt: '2026-01-02'
      }
    }));
    Sinon.stub(GroupMember, 'findAll').resolves([ {
      id: 30,
      pilotId: 1,
      role: 'admin',
      joinedAt: '2026-01-01',
      Pilot: { id: 1, userName: 'Alice', email: 'alice@example.com' }
    } ]);
    Sinon.stub(GroupInvitation, 'findAll').resolves([ {
      id: 41,
      type: 'link',
      selector: 'savedSel',
      encryptedVerifier: accessTokens.encryptAccessToken('savedVer'),
      createdAt: '2026-01-04T00:00:00.000Z',
      expiresAt: null
    } ]);

    const result = await groupHandler(request('detail', { groupId: 5 }));

    expect(result.error).to.equal(undefined);
    expect(result.invitations[0].url)
      .to.contain('/groups/invite/savedSel/savedVer');
  });

  it('validates email invitation ownership before showing invitation info', async () => {
    const invitation = invitationRecord({
      email: 'someone-else@example.com',
      Group: { id: 5, name: 'Club', description: '' },
      Inviter: { id: 2, userName: 'Bob', email: 'bob@example.com' }
    });
    Sinon.stub(GroupInvitation, 'findOne').resolves(invitation);
    Sinon.stub(accessTokens, 'verifyAccessToken').resolves(true);
    Sinon.stub(Pilot, 'findByPk').resolves({ id: 1, email: 'alice@example.com' });

    const result = await groupHandler(request('invite/info', {
      selector: 'sel1',
      verifier: 'ver1'
    }));

    expect(result.error.type).to.equal(errorTypes.VALIDATION_ERROR);
    expect(result.error.message).to.contain('different email');
  });

  it('accepts an email invitation once and adds the pilot as a member', async () => {
    const invitation = invitationRecord({
      Group: { id: 5, name: 'Club', description: '' },
      Inviter: { id: 2, userName: 'Bob', email: 'bob@example.com' }
    });
    Sinon.stub(GroupInvitation, 'findOne').resolves(invitation);
    Sinon.stub(accessTokens, 'verifyAccessToken').resolves(true);
    const pilot = { id: 1, email: 'alice@example.com' };
    Sinon.stub(Pilot, 'findByPk').resolves(pilot);
    Sinon.stub(GroupMember, 'findOne').resolves(null);
    const memberCreate = Sinon.stub(GroupMember, 'create').resolves({ id: 30 });
    Sinon.stub(Group, 'findByPk').resolves({ id: 5, name: 'Club', description: '' });
    stubEmptySnapshot();

    const result = await groupHandler(request('invite/accept', {
      selector: 'sel1',
      verifier: 'ver1'
    }));

    expect(result.error).to.equal(undefined);
    expect(memberCreate.calledOnce).to.equal(true);
    expect(memberCreate.firstCall.args[0]).to.deep.include({
      groupId: 5,
      pilotId: 1,
      role: 'member'
    });
    expect(invitation.update.firstCall.args[0]).to.deep.equal({ status: 'accepted' });
    expect(result.group.id).to.equal(5);
  });

  it('keeps a reusable link invitation pending after acceptance', async () => {
    const invitation = invitationRecord({
      id: 13,
      type: 'link',
      email: null,
      Group: { id: 5, name: 'Club', description: '' },
      Inviter: { id: 2, userName: 'Bob', email: 'bob@example.com' }
    });
    Sinon.stub(GroupInvitation, 'findOne').resolves(invitation);
    Sinon.stub(accessTokens, 'verifyAccessToken').resolves(true);
    Sinon.stub(Pilot, 'findByPk').resolves({ id: 1, email: 'alice@example.com' });
    Sinon.stub(GroupMember, 'findOne').resolves(membershipRecord({ role: 'member' }));
    const memberCreate = Sinon.stub(GroupMember, 'create');
    Sinon.stub(Group, 'findByPk').resolves({ id: 5, name: 'Club', description: '' });
    stubEmptySnapshot();

    const result = await groupHandler(request('invite/accept', {
      selector: 'sel1',
      verifier: 'ver1'
    }));

    expect(result.error).to.equal(undefined);
    expect(memberCreate.called).to.equal(false);
    expect(invitation.update.called).to.equal(false);
  });

  it('prevents removing or demoting the last admin', async () => {
    Sinon.stub(GroupMember, 'count').resolves(1);
    const target = membershipRecord({ id: 31, pilotId: 2 });
    Sinon.stub(GroupMember, 'findOne').callsFake(options => {
      if (options.where.pilotId === 1) {
        return Promise.resolve(membershipRecord());
      }
      return Promise.resolve(target);
    });

    const removeResult = await groupHandler(request('members/remove', {
      groupId: 5,
      pilotId: 2
    }));
    expect(removeResult.error.type).to.equal(errorTypes.VALIDATION_ERROR);
    expect(target.destroy.called).to.equal(false);

    const demoteResult = await groupHandler(request('members/demote', {
      groupId: 5,
      pilotId: 2
    }));
    expect(demoteResult.error.type).to.equal(errorTypes.VALIDATION_ERROR);
    expect(target.update.called).to.equal(false);
  });

  it('prevents the last admin from leaving', async () => {
    const membership = membershipRecord();
    Sinon.stub(GroupMember, 'findOne').resolves(membership);
    Sinon.stub(GroupMember, 'count').resolves(1);

    const result = await groupHandler(request('leave', { groupId: 5 }));

    expect(result.error.type).to.equal(errorTypes.VALIDATION_ERROR);
    expect(membership.destroy.called).to.equal(false);
  });

  it('deletes a group and makes flights shared only with it private', async () => {
    Sinon.stub(GroupMember, 'findOne').resolves(membershipRecord());
    Sinon.stub(db, 'transaction').callsFake(callback => Promise.resolve(callback('tx')));
    Sinon.stub(FlightGroup, 'findAll').callsFake(options => {
      if (options.where.groupId === 5) {
        return Promise.resolve([{ flightId: 11 }, { flightId: 12 }]);
      }
      return Promise.resolve([ { flightId: 12 } ]);
    });
    const linkDestroy = Sinon.stub(FlightGroup, 'destroy').resolves();
    const flightUpdate = Sinon.stub(Flight, 'update').resolves([ 1 ]);
    const invitationDestroy = Sinon.stub(GroupInvitation, 'destroy').resolves();
    const memberDestroy = Sinon.stub(GroupMember, 'destroy').resolves();
    const groupDestroy = Sinon.stub(Group, 'destroy').resolves();
    Sinon.stub(Pilot, 'findByPk').resolves({ id: 1, email: 'alice@example.com' });
    const snapshotFindAll = Sinon.stub(GroupMember, 'findAll').resolves([]);
    const invitationFindAll = Sinon.stub(GroupInvitation, 'findAll').resolves([]);

    const result = await groupHandler(request('delete', { groupId: 5 }));

    expect(result.error).to.equal(undefined);
    expect(linkDestroy.calledOnce).to.equal(true);
    expect(flightUpdate.calledOnce).to.equal(true);
    expect(flightUpdate.firstCall.args[0]).to.deep.equal({ visibility: 'me' });
    const flightWhere = flightUpdate.firstCall.args[1].where;
    expect(flightWhere.id[Sequelize.Op.in]).to.deep.equal([ 11 ]);
    expect(flightWhere.visibility).to.equal('groups');
    expect(invitationDestroy.calledOnce).to.equal(true);
    expect(memberDestroy.calledOnce).to.equal(true);
    expect(groupDestroy.calledOnce).to.equal(true);
    expect(snapshotFindAll.called).to.equal(true);
    expect(invitationFindAll.called).to.equal(true);
    expect(result.deletedGroupId).to.equal(5);
  });
});
