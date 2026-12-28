import React from 'react';
import Button from '../common/buttons/button';
import EmptyList from '../common/empty-list';
import GroupEditModal from './group-edit-modal';
import GroupModel from '../../models/group';
import navigationService from '../../services/navigation-service';
import Notice from '../common/notice/notice';
import Section from '../common/section/section';
import SectionLoader from '../common/section/section-loader';
import SectionTitle from '../common/section/section-title';

require('./group-views.less');


export default class GroupListSection extends React.Component {
  constructor() {
    super();
    this.state = {
      groups: null,
      pendingInvitations: [],
      loadingError: null,
      actionError: null,
      isLoading: true,
      showCreateModal: false
    };

    this.loadGroups = this.loadGroups.bind(this);
    this.handleOpenCreateModal = this.handleOpenCreateModal.bind(this);
    this.handleCloseCreateModal = this.handleCloseCreateModal.bind(this);
    this.handleGroupSaved = this.handleGroupSaved.bind(this);
    this.handleAcceptInvitation = this.handleAcceptInvitation.bind(this);
    this.handleDeclineInvitation = this.handleDeclineInvitation.bind(this);
  }

  componentDidMount() {
    this.loadGroups();
  }

  handleOpenCreateModal() {
    this.setState({ showCreateModal: true, actionError: null });
  }

  handleCloseCreateModal() {
    this.setState({ showCreateModal: false });
  }

  handleGroupSaved(response) {
    this.setState({ showCreateModal: false });
    if (response && response.group && response.group.id) {
      navigationService.goToGroupView(response.group.id);
    } else {
      this.loadGroups();
    }
  }

  handleOpenGroup(groupId) {
    navigationService.goToGroupView(groupId);
  }

  handleAcceptInvitation(invitationId) {
    this.setState({ actionError: null });
    GroupModel.acceptInvitation({ invitationId })
      .then(response => {
        this.setState({
          groups: response.groups || [],
          pendingInvitations: response.pendingInvitations || []
        });
        if (response && response.group && response.group.id) {
          navigationService.goToGroupView(response.group.id);
        }
      })
      .catch(error => this.setState({ actionError: error }));
  }

  handleDeclineInvitation(invitationId) {
    this.setState({ actionError: null });
    GroupModel.declineInvitation(invitationId)
      .then(response => {
        this.setState({
          groups: response.groups || [],
          pendingInvitations: response.pendingInvitations || []
        });
      })
      .catch(error => this.setState({ actionError: error }));
  }

  loadGroups() {
    this.setState({ isLoading: true, loadingError: null });
    return GroupModel.loadList()
      .then(response => {
        this.setState({
          groups: response.groups || [],
          pendingInvitations: response.pendingInvitations || [],
          isLoading: false,
          loadingError: null,
          actionError: null
        });
      })
      .catch(error => {
        this.setState({
          isLoading: false,
          loadingError: error
        });
      });
  }

  renderInvitations() {
    if (!this.state.pendingInvitations.length) {
      return null;
    }

    return (
      <Section>
        <SectionTitle>Pending group invitations</SectionTitle>
        {this.state.pendingInvitations.map(invitation => {
          const inviterName = invitation.inviter
            ? invitation.inviter.userName || invitation.inviter.email
            : '';
          return (
            <div className='group-row' key={invitation.id}>
              <div className='group-row-main'>
                <div className='group-row-name'>{invitation.group.name}</div>
                <div className='group-row-description'>
                  {inviterName ? `Invited by ${inviterName}` : 'Group invitation'}
                </div>
              </div>
              <div className='group-row-actions'>
                <Button
                  caption='Accept'
                  buttonStyle='primary'
                  isFitContent={true}
                  isAllScreens={true}
                  isSmall={true}
                  onClick={() => this.handleAcceptInvitation(invitation.id)}
                />
                <Button
                  caption='Decline'
                  buttonStyle='warning'
                  isFitContent={true}
                  isAllScreens={true}
                  isSmall={true}
                  onClick={() => this.handleDeclineInvitation(invitation.id)}
                />
              </div>
            </div>
          );
        })}
      </Section>
    );
  }

  renderGroups() {
    if (this.state.loadingError) {
      return (
        <Section>
          <SectionTitle>Groups</SectionTitle>
          <Notice
            type='error'
            text={this.state.loadingError.message}
            isPadded={false}
          />
          <div className='group-leave-row'>
            <Button
              caption='Try again'
              buttonStyle='secondary'
              isFitContent={true}
              isAllScreens={true}
              onClick={this.loadGroups}
            />
          </div>
        </Section>
      );
    }

    if (this.state.isLoading && !this.state.groups) {
      return <SectionLoader/>;
    }

    const groups = this.state.groups || [];
    return (
      <Section>
        <SectionTitle>Groups</SectionTitle>
        {this.state.actionError && (
          <Notice
            type='error'
            text={this.state.actionError.message}
            isPadded={false}
          />
        )}
        <div className='group-section-toolbar'>
          <Button
            caption='Add Group'
            buttonStyle='primary'
            isFitContent={true}
            isAllScreens={true}
            onClick={this.handleOpenCreateModal}
          />
        </div>
        {groups.length === 0 ? (
          <EmptyList
            ofWhichItems='groups'
            onAdding={this.handleOpenCreateModal}
          />
        ) : (
          groups.map(group => (
            <div
              className='group-row x-clickable'
              key={group.id}
              onClick={() => this.handleOpenGroup(group.id)}
            >
              <div className='group-row-main'>
                <div className='group-row-name'>{group.name}</div>
                {group.description && (
                  <div className='group-row-description'>{group.description}</div>
                )}
              </div>
              <div className='group-row-meta'>
                <span className='group-role-badge'>
                  {group.role === 'admin' ? 'Admin' : 'Member'}
                </span>
                {group.memberCount !== null && group.memberCount !== undefined && (
                  <span className='group-member-count'>
                    {group.memberCount} {group.memberCount === 1 ? 'member' : 'members'}
                  </span>
                )}
              </div>
            </div>
          ))
        )}
      </Section>
    );
  }

  render() {
    return (
      <div>
        {this.renderInvitations()}
        {this.renderGroups()}
        {this.state.showCreateModal && (
          <GroupEditModal
            onClose={this.handleCloseCreateModal}
            onSaved={this.handleGroupSaved}
          />
        )}
      </div>
    );
  }
}
