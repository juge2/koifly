import Sequelize from 'sequelize';
import db from '../../orm/sequelize-db';
import errorTypes from '../../errors/error-types';
import KoiflyError from '../../errors/error';
import normalizeError from '../../errors/normalize-error';
import emailMessageTemplates from '../../constants/email-message-templates';
import Flight from '../../orm/models/flights';
import FlightGroup from '../../orm/models/flight-groups';
import Group from '../../orm/models/groups';
import GroupInvitation from '../../orm/models/group-invitations';
import GroupMember from '../../orm/models/group-members';
import Pilot from '../../orm/models/pilots';
import {
  createAccessToken,
  encryptAccessToken,
  verifyAccessToken
} from '../helpers/access-tokens';
import {
  buildGroupInviteUrl,
  formatGroup,
  getGroupDetail,
  getGroupsSnapshot
} from '../helpers/group-data';
import sendMail from '../helpers/send-mail';

const { Op } = Sequelize;
const DAY_MS = 24 * 60 * 60 * 1000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;


function getPayload(request) {
  return request.payload || {};
}


function getInput(request, key) {
  const payload = getPayload(request);
  if (payload[key] !== undefined) {
    return payload[key];
  }
  return request.query ? request.query[key] : undefined;
}


function parseId(value) {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  const number = Number(value);
  if (!Number.isInteger(number) || number <= 0) {
    return null;
  }
  return number;
}


function requireId(value, fieldName) {
  const id = parseId(value);
  if (!id) {
    throw new KoiflyError(errorTypes.BAD_REQUEST, `${fieldName} is required`);
  }
  return id;
}


function normalizeEmail(value) {
  if (typeof value !== 'string') {
    return '';
  }
  return value.trim().toLowerCase();
}


function normalizeName(value) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'Group name is required');
  }
  return value.trim();
}


function normalizeDescription(value) {
  if (value === undefined || value === null) {
    return '';
  }
  if (typeof value !== 'string') {
    throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'Description must be text');
  }
  return value.trim();
}


function escapeHtml(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}


function isExpired(invitation) {
  return Boolean(invitation.expiresAt && new Date(invitation.expiresAt).getTime() <= Date.now());
}


function formatInvitation(invitation) {
  return {
    id: invitation.id,
    groupId: invitation.groupId,
    type: invitation.type,
    email: invitation.email || null,
    selector: invitation.selector || null,
    status: invitation.status,
    expiresAt: invitation.expiresAt || null,
    createdAt: invitation.createdAt,
    updatedAt: invitation.updatedAt
  };
}


async function getPilot(pilotId) {
  const pilot = await Pilot.findByPk(pilotId);
  if (!pilot) {
    throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
  }
  return pilot;
}


async function requireMembership(pilotId, groupId, requireAdmin = false) {
  if (!groupId) {
    throw new KoiflyError(errorTypes.BAD_REQUEST, 'Group id is required');
  }

  const membership = await GroupMember.findOne({
    where: { groupId, pilotId }
  });

  if (!membership || (requireAdmin && membership.role !== 'admin')) {
    throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
  }
  return membership;
}


async function getGroupOrThrow(groupId) {
  const group = await Group.findByPk(groupId);
  if (!group) {
    throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
  }
  return group;
}


async function getSnapshotForPilotId(pilotId) {
  const pilot = await getPilot(pilotId);
  return getGroupsSnapshot(pilot);
}


async function createGroup(request, pilotId) {
  const payload = getPayload(request);
  const name = normalizeName(payload.name);
  const description = normalizeDescription(payload.description);

  const group = await db.transaction(async transaction => {
    const created = await Group.create({ name, description }, { transaction });
    await GroupMember.create({
      groupId: created.id,
      pilotId,
      role: 'admin',
      joinedAt: new Date()
    }, { transaction });
    return created;
  });

  const pilot = await getPilot(pilotId);
  const snapshot = await getGroupsSnapshot(pilot);
  return Object.assign({
    group: formatGroup(group, 'admin', 1)
  }, snapshot);
}


async function updateGroup(request, pilotId) {
  const groupId = requireId(getInput(request, 'groupId'), 'Group id');
  await requireMembership(pilotId, groupId, true);
  const payload = getPayload(request);
  const name = normalizeName(payload.name);
  const description = normalizeDescription(payload.description);
  const group = await getGroupOrThrow(groupId);
  const updatedGroup = await group.update({ name, description });

  const snapshot = await getSnapshotForPilotId(pilotId);
  return Object.assign({
    group: formatGroup(updatedGroup, 'admin')
  }, snapshot);
}


async function deleteGroup(request, pilotId) {
  const groupId = requireId(getInput(request, 'groupId'), 'Group id');
  await requireMembership(pilotId, groupId, true);

  await db.transaction(async transaction => {
    const links = await FlightGroup.findAll({
      where: { groupId },
      attributes: [ 'flightId' ],
      transaction
    });
    const flightIds = [ ...new Set((links || []).map(link => link.flightId)) ];

    await FlightGroup.destroy({ where: { groupId }, transaction });

    if (flightIds.length) {
      const remainingLinks = await FlightGroup.findAll({
        where: { flightId: { [Op.in]: flightIds } },
        attributes: [ 'flightId' ],
        transaction
      });
      const remainingFlightIds = new Set((remainingLinks || []).map(link => link.flightId));
      const privateFlightIds = flightIds.filter(flightId => !remainingFlightIds.has(flightId));

      if (privateFlightIds.length) {
        await Flight.update(
          { visibility: 'me' },
          {
            where: {
              id: { [Op.in]: privateFlightIds },
              visibility: 'groups'
            },
            transaction
          }
        );
      }
    }

    await GroupInvitation.destroy({ where: { groupId }, transaction });
    await GroupMember.destroy({ where: { groupId }, transaction });
    await Group.destroy({ where: { id: groupId }, transaction });
  });

  const snapshot = await getSnapshotForPilotId(pilotId);
  return Object.assign({ deletedGroupId: groupId }, snapshot);
}


function groupDetail(request, pilotId) {
  const groupId = requireId(getInput(request, 'groupId'), 'Group id');
  return getGroupDetail(groupId, pilotId);
}


async function inviteByEmail(request, pilotId) {
  const groupId = requireId(getInput(request, 'groupId'), 'Group id');
  await requireMembership(pilotId, groupId, true);
  const payload = getPayload(request);
  const email = normalizeEmail(payload.email);

  if (!email || email.length > 254 || !EMAIL_PATTERN.test(email)) {
    throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'Enter a valid email address');
  }

  const group = await getGroupOrThrow(groupId);
  const inviter = await getPilot(pilotId);
  const targetPilot = await Pilot.findOne({ where: { email } });

  if (targetPilot) {
    const existingMember = await GroupMember.findOne({
      where: { groupId, pilotId: targetPilot.id }
    });
    if (existingMember) {
      throw new KoiflyError(
        errorTypes.VALIDATION_ERROR,
        'This pilot is already a member of the group'
      );
    }
  }

  const accessToken = await createAccessToken();
  const encryptedVerifier = encryptAccessToken(accessToken.verifier);
  let invitation = await GroupInvitation.findOne({
    where: {
      groupId,
      type: 'email',
      email,
      status: 'pending'
    }
  });

  if (invitation) {
    invitation = await invitation.update({
      selector: accessToken.selector,
      tokenHash: accessToken.tokenHash,
      encryptedVerifier,
      invitedById: pilotId,
      status: 'pending',
      expiresAt: null
    });
  } else {
    invitation = await GroupInvitation.create({
      groupId,
      invitedById: pilotId,
      email,
      selector: accessToken.selector,
      tokenHash: accessToken.tokenHash,
      encryptedVerifier,
      type: 'email',
      status: 'pending',
      expiresAt: null
    });
  }

  const url = buildGroupInviteUrl(
    accessToken.selector,
    accessToken.verifier,
    !targetPilot
  );
  const template = targetPilot
    ? emailMessageTemplates.GROUP_INVITATION
    : emailMessageTemplates.GROUP_INVITATION_SIGNUP;
  const inviterName = inviter.userName || inviter.email || 'A Koifly pilot';
  const templateData = {
    groupName: escapeHtml(group.name),
    inviterName: escapeHtml(inviterName),
    url
  };

  let emailSent = true;
  try {
    await sendMail(email, template, templateData);
  } catch (error) {
    emailSent = false;
    // eslint-disable-next-line no-console
    console.error('Failed to send group invitation email:', error);
  }

  const snapshot = await getGroupsSnapshot(inviter);
  return Object.assign({
    invitation: formatInvitation(invitation),
    emailSent
  }, snapshot);
}


async function createInviteLink(request, pilotId) {
  const groupId = requireId(getInput(request, 'groupId'), 'Group id');
  await requireMembership(pilotId, groupId, true);

  const payload = getPayload(request);
  let expiresInDays = null;
  if (payload.expiresInDays !== undefined && payload.expiresInDays !== null &&
    payload.expiresInDays !== ''
  ) {
    expiresInDays = Number(payload.expiresInDays);
    if (!Number.isInteger(expiresInDays) || expiresInDays <= 0 || expiresInDays > 3650) {
      throw new KoiflyError(
        errorTypes.VALIDATION_ERROR,
        'Invite link expiry must be between 1 and 3650 days'
      );
    }
  }

  const accessToken = await createAccessToken();
  const encryptedVerifier = encryptAccessToken(accessToken.verifier);
  const expiresAt = expiresInDays
    ? new Date(Date.now() + (expiresInDays * DAY_MS))
    : null;
  const invitation = await GroupInvitation.create({
    groupId,
    invitedById: pilotId,
    email: null,
    selector: accessToken.selector,
    tokenHash: accessToken.tokenHash,
    encryptedVerifier,
    type: 'link',
    status: 'pending',
    expiresAt
  });

  const snapshot = await getSnapshotForPilotId(pilotId);
  return Object.assign({
    invitation: Object.assign(formatInvitation(invitation), {
      url: buildGroupInviteUrl(accessToken.selector, accessToken.verifier, false)
    })
  }, snapshot);
}


async function revokeInvitation(request, pilotId) {
  const invitationId = requireId(getInput(request, 'invitationId'), 'Invitation id');
  const invitation = await GroupInvitation.findByPk(invitationId);

  if (!invitation || invitation.status !== 'pending') {
    throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
  }

  await requireMembership(pilotId, invitation.groupId, true);
  const updated = await invitation.update({ status: 'revoked' });
  const snapshot = await getSnapshotForPilotId(pilotId);
  return Object.assign({ invitation: formatInvitation(updated) }, snapshot);
}


async function findValidInvitation(request) {
  const selector = getInput(request, 'selector');
  const verifier = getInput(request, 'verifier');

  if (!selector || !verifier) {
    throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
  }

  const invitation = await GroupInvitation.findOne({
    where: { selector },
    include: [
      { model: Group, as: 'Group', attributes: ['id', 'name', 'description'] },
      { model: Pilot, as: 'Inviter', attributes: ['id', 'userName', 'email'] }
    ]
  });

  if (!invitation || invitation.status !== 'pending' ||
    !invitation.Group || isExpired(invitation)
  ) {
    throw new KoiflyError(
      errorTypes.RECORD_NOT_FOUND,
      'Invitation link is invalid or has expired'
    );
  }

  const isValidToken = await verifyAccessToken(verifier, invitation.tokenHash);
  if (!isValidToken) {
    throw new KoiflyError(
      errorTypes.RECORD_NOT_FOUND,
      'Invitation link is invalid or has expired'
    );
  }

  return invitation;
}


function ensureEmailInvitationMatchesPilot(invitation, pilot) {
  if (invitation.type !== 'email') {
    return;
  }
  if (normalizeEmail(invitation.email) !== normalizeEmail(pilot.email)) {
    throw new KoiflyError(
      errorTypes.VALIDATION_ERROR,
      'This invitation was sent to a different email address'
    );
  }
}


async function invitationInfo(request, pilotId) {
  const invitation = await findValidInvitation(request);
  const pilot = await getPilot(pilotId);
  await ensureEmailInvitationMatchesPilot(invitation, pilot);

  const existingMembership = await GroupMember.findOne({
    where: { groupId: invitation.groupId, pilotId }
  });

  return {
    group: {
      id: invitation.Group.id,
      name: invitation.Group.name,
      description: invitation.Group.description || ''
    },
    invitation: {
      id: invitation.id,
      type: invitation.type,
      email: invitation.email || null,
      expiresAt: invitation.expiresAt || null,
      createdAt: invitation.createdAt
    },
    inviter: invitation.Inviter ? {
      id: invitation.Inviter.id,
      userName: invitation.Inviter.userName || null,
      email: invitation.Inviter.email || null
    } : null,
    alreadyMember: Boolean(existingMembership)
  };
}


async function findEmailInvitationForAccept(payload, pilot) {
  const invitationId = requireId(payload.invitationId, 'Invitation id');
  const invitation = await GroupInvitation.findOne({
    where: {
      id: invitationId,
      type: 'email',
      status: 'pending'
    }
  });

  if (!invitation || isExpired(invitation)) {
    throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
  }
  await ensureEmailInvitationMatchesPilot(invitation, pilot);
  return invitation;
}


async function acceptInvitation(request, pilotId) {
  const payload = getPayload(request);
  const pilot = await getPilot(pilotId);
  let invitation;

  if (payload.invitationId !== undefined) {
    invitation = await findEmailInvitationForAccept(payload, pilot);
  } else {
    invitation = await findValidInvitation(request);
    await ensureEmailInvitationMatchesPilot(invitation, pilot);
  }

  const existingMembership = await GroupMember.findOne({
    where: { groupId: invitation.groupId, pilotId }
  });

  if (!existingMembership) {
    await GroupMember.create({
      groupId: invitation.groupId,
      pilotId,
      role: 'member',
      joinedAt: new Date()
    });
  }

  if (invitation.type === 'email' && invitation.status === 'pending') {
    await invitation.update({ status: 'accepted' });
  }

  const group = await getGroupOrThrow(invitation.groupId);
  const snapshot = await getGroupsSnapshot(pilot);
  return Object.assign({
    group: formatGroup(group, 'member')
  }, snapshot);
}


async function declineInvitation(request, pilotId) {
  const payload = getPayload(request);
  const invitationId = requireId(payload.invitationId, 'Invitation id');
  const pilot = await getPilot(pilotId);
  const invitation = await GroupInvitation.findOne({
    where: {
      id: invitationId,
      type: 'email',
      status: 'pending'
    }
  });

  if (!invitation) {
    throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
  }
  await ensureEmailInvitationMatchesPilot(invitation, pilot);
  await invitation.update({ status: 'revoked' });
  return getGroupsSnapshot(pilot);
}


async function removeMember(request, pilotId) {
  const groupId = requireId(getInput(request, 'groupId'), 'Group id');
  const targetPilotId = requireId(getInput(request, 'pilotId'), 'Pilot id');
  await requireMembership(pilotId, groupId, true);

  const target = await GroupMember.findOne({
    where: { groupId, pilotId: targetPilotId }
  });
  if (!target) {
    throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
  }

  if (target.role === 'admin') {
    const adminCount = await GroupMember.count({
      where: { groupId, role: 'admin' }
    });
    if (adminCount <= 1) {
      throw new KoiflyError(
        errorTypes.VALIDATION_ERROR,
        'A group must have at least one admin'
      );
    }
  }

  await target.destroy();
  const snapshot = await getSnapshotForPilotId(pilotId);
  return Object.assign({ removedPilotId: targetPilotId }, snapshot);
}


async function promoteMember(request, pilotId) {
  const groupId = requireId(getInput(request, 'groupId'), 'Group id');
  const targetPilotId = requireId(getInput(request, 'pilotId'), 'Pilot id');
  await requireMembership(pilotId, groupId, true);

  const target = await GroupMember.findOne({
    where: { groupId, pilotId: targetPilotId }
  });
  if (!target) {
    throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
  }

  if (target.role !== 'admin') {
    await target.update({ role: 'admin' });
  }

  return getSnapshotForPilotId(pilotId);
}


async function demoteMember(request, pilotId) {
  const groupId = requireId(getInput(request, 'groupId'), 'Group id');
  const targetPilotId = requireId(getInput(request, 'pilotId'), 'Pilot id');
  await requireMembership(pilotId, groupId, true);

  const target = await GroupMember.findOne({
    where: { groupId, pilotId: targetPilotId }
  });
  if (!target) {
    throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
  }

  if (target.role === 'admin') {
    const adminCount = await GroupMember.count({
      where: { groupId, role: 'admin' }
    });
    if (adminCount <= 1) {
      throw new KoiflyError(
        errorTypes.VALIDATION_ERROR,
        'A group must have at least one admin'
      );
    }
    await target.update({ role: 'member' });
  }

  return getSnapshotForPilotId(pilotId);
}


async function leaveGroup(request, pilotId) {
  const groupId = requireId(getInput(request, 'groupId'), 'Group id');
  const membership = await requireMembership(pilotId, groupId);

  if (membership.role === 'admin') {
    const adminCount = await GroupMember.count({
      where: { groupId, role: 'admin' }
    });
    if (adminCount <= 1) {
      throw new KoiflyError(
        errorTypes.VALIDATION_ERROR,
        'You are the last admin. Promote another member or delete the group first'
      );
    }
  }

  await membership.destroy();
  return getSnapshotForPilotId(pilotId);
}


/**
 * Handles all authenticated group management and invitation actions.
 * Actions use paths under /api/groups/{action*}.
 * @param {object} request
 * @returns {Promise.<object>}
 */
export default async function groupHandler(request) {
  const pilotId = request.auth.credentials.userId;
  const action = request.params.action;

  try {
    switch (action) {
      case 'list':
        return await getSnapshotForPilotId(pilotId);
      case 'create':
        return await createGroup(request, pilotId);
      case 'update':
        return await updateGroup(request, pilotId);
      case 'delete':
        return await deleteGroup(request, pilotId);
      case 'detail':
      case 'members':
        return await groupDetail(request, pilotId);
      case 'invite/email':
        return await inviteByEmail(request, pilotId);
      case 'invite/link/create':
        return await createInviteLink(request, pilotId);
      case 'invite/revoke':
      case 'invite/link/revoke':
        return await revokeInvitation(request, pilotId);
      case 'invite/info':
        return await invitationInfo(request, pilotId);
      case 'invite/accept':
        return await acceptInvitation(request, pilotId);
      case 'invite/decline':
        return await declineInvitation(request, pilotId);
      case 'members/remove':
        return await removeMember(request, pilotId);
      case 'members/promote':
        return await promoteMember(request, pilotId);
      case 'members/demote':
        return await demoteMember(request, pilotId);
      case 'leave':
        return await leaveGroup(request, pilotId);
      default:
        throw new KoiflyError(errorTypes.BAD_REQUEST);
    }
  } catch (error) {
    return { error: normalizeError(error) };
  }
}
