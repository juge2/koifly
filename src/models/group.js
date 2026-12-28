import BaseModel from './base-model';
import dataService from '../services/data-service';
import errorTypes from '../errors/error-types';
import KoiflyError from '../errors/error';


let GroupModel = {
  keys: {
    single: 'group',
    plural: 'groups'
  },

  loadList() {
    return dataService.fetchGroups();
  },

  getDetail(groupId) {
    return dataService.fetchGroupDetail(groupId);
  },

  getListOutput() {
    const groupsStore = dataService.getStoreContent('groups');
    const invitationsStore = dataService.getStoreContent('groupInvitations');
    if (groupsStore === null && invitationsStore === null) {
      return null;
    }

    const groups = Object.values(groupsStore || {})
      .sort((a, b) => String(a.name).localeCompare(String(b.name)));
    const pendingInvitations = Object.values(invitationsStore || {})
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

    return { groups, pendingInvitations };
  },

  getItemOutput(groupId) {
    const groupsStore = dataService.getStoreContent('groups');
    if (!groupsStore) {
      return null;
    }
    if (!groupsStore[groupId]) {
      return { error: new KoiflyError(errorTypes.RECORD_NOT_FOUND) };
    }
    return groupsStore[groupId];
  },

  createGroup(name, description) {
    return dataService.createGroup(name, description);
  },

  updateGroup(groupId, name, description) {
    return dataService.updateGroup(groupId, name, description);
  },

  deleteGroup(groupId) {
    return dataService.deleteGroup(groupId);
  },

  inviteByEmail(groupId, email) {
    return dataService.inviteGroupMember(groupId, email);
  },

  createInviteLink(groupId, expiresInDays) {
    return dataService.createGroupInviteLink(groupId, expiresInDays);
  },

  revokeInvitation(invitationId) {
    return dataService.revokeGroupInvitation(invitationId);
  },

  removeMember(groupId, pilotId) {
    return dataService.removeGroupMember(groupId, pilotId);
  },

  promoteMember(groupId, pilotId) {
    return dataService.promoteGroupMember(groupId, pilotId);
  },

  demoteMember(groupId, pilotId) {
    return dataService.demoteGroupMember(groupId, pilotId);
  },

  leaveGroup(groupId) {
    return dataService.leaveGroup(groupId);
  },

  getInvitationInfo(selector, verifier) {
    return dataService.getGroupInvitationInfo(selector, verifier);
  },

  acceptInvitation(data) {
    return dataService.acceptGroupInvitation(data);
  },

  declineInvitation(invitationId) {
    return dataService.declineGroupInvitation(invitationId);
  }
};


GroupModel = Object.assign({}, BaseModel, GroupModel);
export default GroupModel;
