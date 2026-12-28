import Sequelize from 'sequelize';
import errorTypes from '../../errors/error-types';
import KoiflyError from '../../errors/error';
import Group from '../../orm/models/groups';
import GroupInvitation from '../../orm/models/group-invitations';
import GroupMember from '../../orm/models/group-members';
import Pilot from '../../orm/models/pilots';
import { decryptAccessToken } from './access-tokens';

const ROOT_URL = require('../../config/variables').server.rootUrl;
const { Op } = Sequelize;

function notExpiredWhere(now) {
  return {
    [Op.or]: [
      { expiresAt: null },
      { expiresAt: { [Op.gt]: now } }
    ]
  };
}


/**
 * Builds a full group invitation URL.
 * @param {string} selector
 * @param {string} verifier
 * @param {boolean} [isSignup]
 * @returns {string}
 */
export function buildGroupInviteUrl(selector, verifier, isSignup = false) {
  const path = `/groups/invite/${encodeURIComponent(selector)}/${encodeURIComponent(verifier)}`;
  return `${ROOT_URL}${isSignup ? `${path}?signup=1` : path}`;
}


/**
 * @param {object} group
 * @param {string} role
 * @param {number} [memberCount]
 * @returns {object}
 */
export function formatGroup(group, role, memberCount) {
  return {
    id: group.id,
    name: group.name,
    description: group.description || '',
    role,
    memberCount: memberCount === undefined ? null : memberCount,
    createdAt: group.createdAt,
    updatedAt: group.updatedAt
  };
}


/**
 * Returns pending email invitations addressed to a pilot.
 * @param {string} email
 * @returns {Promise.<Array<object>>}
 */
export async function getPendingInvitationsForPilot(email) {
  if (!email) {
    return [];
  }

  const now = new Date();
  const rows = await GroupInvitation.findAll({
    where: Object.assign({
      type: 'email',
      email,
      status: 'pending'
    }, notExpiredWhere(now)),
    include: [
      { model: Group, as: 'Group', attributes: ['id', 'name', 'description'] },
      { model: Pilot, as: 'Inviter', attributes: ['id', 'userName', 'email'] }
    ],
    order: [ ['createdAt', 'DESC'] ]
  });

  return (rows || [])
    .filter(row => row && row.Group)
    .map(row => ({
      id: row.id,
      group: {
        id: row.Group.id,
        name: row.Group.name,
        description: row.Group.description || ''
      },
      inviter: row.Inviter ? {
        id: row.Inviter.id,
        userName: row.Inviter.userName || null,
        email: row.Inviter.email || null
      } : null,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt || null
    }));
}


/**
 * Returns the groups the pilot belongs to and pending invitations for the
 * pilot's email.
 * @param {object} pilot - sequelize pilot instance
 * @returns {Promise.<{groups: Array<object>, pendingInvitations: Array<object>}>}
 */
export async function getGroupsSnapshot(pilot) {
  if (!pilot) {
    return { groups: [], pendingInvitations: [] };
  }

  const memberships = await GroupMember.findAll({
    where: { pilotId: pilot.id },
    include: [
      {
        model: Group,
        as: 'Group',
        attributes: ['id', 'name', 'description', 'createdAt', 'updatedAt']
      }
    ],
    order: [ ['joinedAt', 'ASC'] ]
  });

  const usableMemberships = (memberships || []).filter(membership => membership && membership.Group);
  const groupIds = usableMemberships.map(membership => membership.groupId);

  const memberCounts = {};
  if (groupIds.length) {
    const allMembers = await GroupMember.findAll({
      where: { groupId: { [Op.in]: groupIds } },
      attributes: [ 'groupId' ]
    });
    (allMembers || []).forEach(member => {
      const key = String(member.groupId);
      memberCounts[key] = (memberCounts[key] || 0) + 1;
    });
  }

  const groups = usableMemberships.map(membership => (
    formatGroup(
      membership.Group,
      membership.role,
      memberCounts[String(membership.groupId)] || 1
    )
  ));

  const pendingInvitations = await getPendingInvitationsForPilot(pilot.email);

  return { groups, pendingInvitations };
}


/**
 * Loads full details for a group the pilot belongs to. Pending invitations
 * are only returned to admins.
 * @param {number|string} groupId
 * @param {number|string} pilotId
 * @returns {Promise.<{group: object, members: Array<object>, invitations: Array<object>}>}
 */
export async function getGroupDetail(groupId, pilotId) {
  const membership = await GroupMember.findOne({
    where: { groupId, pilotId },
    include: [
      {
        model: Group,
        as: 'Group',
        attributes: ['id', 'name', 'description', 'createdAt', 'updatedAt']
      }
    ]
  });

  if (!membership || !membership.Group) {
    throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
  }

  const memberRows = await GroupMember.findAll({
    where: { groupId },
    include: [
      {
        model: Pilot,
        as: 'Pilot',
        attributes: ['id', 'userName', 'email']
      }
    ],
    order: [['joinedAt', 'ASC'], ['id', 'ASC']]
  });

  const members = (memberRows || []).map(row => ({
    id: row.id,
    pilotId: row.pilotId,
    userName: row.Pilot ? row.Pilot.userName || null : null,
    email: row.Pilot ? row.Pilot.email || null : null,
    role: row.role,
    joinedAt: row.joinedAt
  }));

  let invitations = [];
  if (membership.role === 'admin') {
    const now = new Date();
    const rows = await GroupInvitation.findAll({
      where: Object.assign({
        groupId,
        status: 'pending'
      }, notExpiredWhere(now)),
      order: [ ['createdAt', 'DESC'] ]
    });

    invitations = (rows || []).map(invitation => {
      if (invitation.type === 'email') {
        return {
          id: invitation.id,
          type: 'email',
          email: invitation.email,
          createdAt: invitation.createdAt,
          expiresAt: invitation.expiresAt || null
        };
      }
      const verifier = invitation.encryptedVerifier
        ? decryptAccessToken(invitation.encryptedVerifier)
        : null;
      return {
        id: invitation.id,
        type: 'link',
        selector: invitation.selector,
        url: verifier ? buildGroupInviteUrl(invitation.selector, verifier, false) : null,
        createdAt: invitation.createdAt,
        expiresAt: invitation.expiresAt || null
      };
    });
  }

  return {
    group: formatGroup(membership.Group, membership.role, members.length),
    members,
    invitations
  };
}
