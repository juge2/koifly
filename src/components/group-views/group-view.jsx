import React from 'react';
import { shape, string } from 'prop-types';
import AppLink from '../common/app-link';
import BreadCrumbs from '../common/bread-crumbs';
import Button from '../common/buttons/button';
import dataService from '../../services/data-service';
import DropdownInput from '../common/inputs/dropdown-input';
import ErrorBox from '../common/notice/error-box';
import GroupEditModal from './group-edit-modal';
import GroupModel from '../../models/group';
import MobileTopMenu from '../common/menu/mobile-top-menu';
import NavigationMenu from '../common/menu/navigation-menu';
import navigationService from '../../services/navigation-service';
import Notice from '../common/notice/notice';
import PilotModel from '../../models/pilot';
import Section from '../common/section/section';
import SectionLoader from '../common/section/section-loader';
import SectionTitle from '../common/section/section-title';
import TextInput from '../common/inputs/text-input';
import Util from '../../utils/util';
import View from '../common/view';
import { copyTextToClipboard } from '../../utils/clipboard';

require('./group-views.less');

const LINK_EXPIRY_OPTIONS = [
  { value: '7', text: '7 days' },
  { value: '30', text: '30 days' },
  { value: '365', text: '1 year' },
  { value: 'never', text: 'Never' }
];

function formatShortDate(value) {
  if (!value) {
    return '—';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return Util.formatDate(Util.dateToString(date)) || '—';
}

function formatExpiry(value) {
  return value ? formatShortDate(value) : 'Never';
}


export default class GroupView extends React.Component {
  constructor() {
    super();
    this.state = {
      detail: null,
      loadingError: null,
      actionError: null,
      showEditModal: false,
      inviteEmail: '',
      inviteSending: false,
      inviteFeedback: null,
      linkExpiry: '7',
      linkSending: false,
      copiedInvitationId: null
    };

    this.handleStoreModified = this.handleStoreModified.bind(this);
    this.loadDetail = this.loadDetail.bind(this);
    this.handleEditClick = this.handleEditClick.bind(this);
    this.handleCloseEditModal = this.handleCloseEditModal.bind(this);
    this.handleEditSaved = this.handleEditSaved.bind(this);
    this.handleDeleteGroup = this.handleDeleteGroup.bind(this);
    this.handleInviteEmailChange = this.handleInviteEmailChange.bind(this);
    this.handleInputChange = this.handleInputChange.bind(this);
    this.handleInviteEmailSubmit = this.handleInviteEmailSubmit.bind(this);
    this.handleCreateLink = this.handleCreateLink.bind(this);
    this.handleCopyLink = this.handleCopyLink.bind(this);
    this.handleMemberAction = this.handleMemberAction.bind(this);
    this.handleLeaveGroup = this.handleLeaveGroup.bind(this);
  }

  componentDidMount() {
    this.loadDetail();
  }

  handleStoreModified() {
    // Group detail is loaded and refreshed explicitly after each mutation.
  }

  handleEditClick() {
    this.setState({ showEditModal: true, actionError: null });
  }

  handleCloseEditModal() {
    this.setState({ showEditModal: false });
  }

  handleEditSaved() {
    this.setState({ showEditModal: false });
    this.loadDetail();
  }

  handleDeleteGroup() {
    if (!window.confirm('Delete this group? Flights shared only with this group will become private.')) {
      return;
    }
    GroupModel.deleteGroup(this.props.match.params.id)
      .then(() => navigationService.goToPilotView())
      .catch(error => this.setState({ actionError: error }));
  }

  handleInputChange(inputName, value) {
    this.setState({ [inputName]: value });
  }

  handleInviteEmailChange(inputName, value) {
    this.setState({ inviteEmail: value, inviteFeedback: null });
  }

  handleInviteEmailSubmit(event) {
    if (event) {
      event.preventDefault();
    }
    this.sendInviteEmail(this.state.inviteEmail);
  }

  handleRevokeInvitation(invitationId) {
    this.setState(prev => ({
      actionError: null,
      copiedInvitationId: prev.copiedInvitationId === invitationId
        ? null
        : prev.copiedInvitationId
    }));
    GroupModel.revokeInvitation(invitationId)
      .then(() => this.loadDetail())
      .catch(error => this.setState({ actionError: error }));
  }

  handleCreateLink() {
    const expiresInDays = this.state.linkExpiry === 'never'
      ? null
      : Number(this.state.linkExpiry);
    this.setState({
      linkSending: true,
      actionError: null,
      copiedInvitationId: null
    });
    GroupModel.createInviteLink(this.props.match.params.id, expiresInDays)
      .then(() => {
        this.setState({ linkSending: false });
        return this.loadDetail();
      })
      .catch(error => {
        this.setState({ linkSending: false, actionError: error });
      });
  }

  handleCopyLink(invitation) {
    copyTextToClipboard(invitation && invitation.url).then(copied => {
      this.setState({
        copiedInvitationId: copied && invitation ? invitation.id : null
      });
    });
  }

  handleMemberAction(action, membership) {
    const groupId = this.props.match.params.id;
    if (action === 'remove' &&
      !window.confirm('Remove this member from the group?')) {
      return;
    }

    let request;
    if (action === 'remove') {
      request = GroupModel.removeMember(groupId, membership.pilotId);
    } else if (action === 'promote') {
      request = GroupModel.promoteMember(groupId, membership.pilotId);
    } else {
      request = GroupModel.demoteMember(groupId, membership.pilotId);
    }

    this.setState({ actionError: null });
    request
      .then(() => this.loadDetail())
      .catch(error => this.setState({ actionError: error }));
  }

  handleLeaveGroup() {
    if (!window.confirm('Leave this group?')) {
      return;
    }
    GroupModel.leaveGroup(this.props.match.params.id)
      .then(() => navigationService.goToPilotView())
      .catch(error => this.setState({ actionError: error }));
  }

  sendInviteEmail(emailValue) {
    const email = String(emailValue || '').trim();
    if (!email) {
      this.setState({ inviteFeedback: { type: 'error', text: 'Enter an email address' } });
      return;
    }

    this.setState({ inviteSending: true, inviteFeedback: null });
    GroupModel.inviteByEmail(this.props.match.params.id, email)
      .then(response => {
        const feedback = response && response.emailSent === false
          ? { type: 'error', text: 'Invitation saved, but the email could not be sent' }
          : { type: 'success', text: 'Invitation sent' };
        this.setState({
          inviteSending: false,
          inviteEmail: '',
          inviteFeedback: feedback
        });
        return this.loadDetail();
      })
      .catch(error => {
        this.setState({
          inviteSending: false,
          inviteFeedback: { type: 'error', text: error.message }
        });
      });
  }

  getCurrentPilotId() {
    return dataService.store.pilot && dataService.store.pilot.id;
  }

  isAdmin() {
    return Boolean(this.state.detail && this.state.detail.group.role === 'admin');
  }

  loadDetail() {
    const groupId = this.props.match.params.id;
    return GroupModel.getDetail(groupId)
      .then(detail => {
        this.setState({
          detail,
          loadingError: null,
          actionError: null
        });
      })
      .catch(error => {
        if (!this.state.detail) {
          this.setState({ loadingError: error });
        } else {
          this.setState({ actionError: error });
        }
      });
  }

  renderNavigationMenu() {
    return <NavigationMenu currentView={PilotModel.getModelKey()}/>;
  }

  renderSimpleLayout(children) {
    return (
      <View onStoreModified={this.handleStoreModified} error={this.state.loadingError}>
        <MobileTopMenu
          leftButtonCaption='Back'
          onLeftClick={navigationService.goToPilotView}
        />
        {this.renderNavigationMenu()}
        {children}
      </View>
    );
  }

  renderLoader() {
    return this.renderSimpleLayout(<SectionLoader/>);
  }

  renderError() {
    return this.renderSimpleLayout(
      <ErrorBox error={this.state.loadingError} onTryAgain={this.loadDetail}/>
    );
  }

  renderMembers() {
    const detail = this.state.detail;
    const currentPilotId = this.getCurrentPilotId();
    const isAdmin = this.isAdmin();

    return (
      <Section>
        <SectionTitle>Members</SectionTitle>
        {detail.members.map(member => {
          const displayName = member.userName || member.email || 'Pilot';
          const isCurrentUser = Number(member.pilotId) === Number(currentPilotId);
          return (
            <div className='group-row' key={member.id || member.pilotId}>
              <div className='group-row-main'>
                <div className='group-row-name'>
                  {displayName}
                  {isCurrentUser && <span className='group-you-label'> (you)</span>}
                </div>
                {member.email && member.email !== displayName && (
                  <div className='group-row-description'>{member.email}</div>
                )}
              </div>
              <div className='group-row-meta'>
                <span className={`group-role-badge${member.role === 'admin' ? ' x-admin' : ''}`}>
                  {member.role === 'admin' ? 'Admin' : 'Member'}
                </span>
                {isAdmin && !isCurrentUser && (
                  <div className='group-row-actions'>
                    {member.role === 'member' ? (
                      <Button
                        caption='Make admin'
                        buttonStyle='secondary'
                        isFitContent={true}
                        isAllScreens={true}
                        isSmall={true}
                        onClick={() => this.handleMemberAction('promote', member)}
                      />
                    ) : (
                      <Button
                        caption='Demote'
                        buttonStyle='secondary'
                        isFitContent={true}
                        isAllScreens={true}
                        isSmall={true}
                        onClick={() => this.handleMemberAction('demote', member)}
                      />
                    )}
                    <Button
                      caption='Remove'
                      buttonStyle='warning'
                      isFitContent={true}
                      isAllScreens={true}
                      isSmall={true}
                      onClick={() => this.handleMemberAction('remove', member)}
                    />
                  </div>
                )}
              </div>
            </div>
          );
        })}

        <div className='group-leave-row'>
          <Button
            caption='Leave group'
            buttonStyle='warning'
            isFitContent={true}
            isAllScreens={true}
            onClick={this.handleLeaveGroup}
          />
        </div>
      </Section>
    );
  }

  renderEmailInvitationForm() {
    return (
      <form className='group-invite-form' onSubmit={this.handleInviteEmailSubmit}>
        <div className='group-invite-input'>
          <TextInput
            inputValue={this.state.inviteEmail}
            labelText='Invite by email:'
            inputName='inviteEmail'
            isEmail={true}
            onChange={this.handleInviteEmailChange}
          />
        </div>
        <Button
          caption={this.state.inviteSending ? 'Sending...' : 'Send invite'}
          type='submit'
          buttonStyle='primary'
          isFitContent={true}
          isAllScreens={true}
          isEnabled={!this.state.inviteSending}
          onClick={this.handleInviteEmailSubmit}
        />
      </form>
    );
  }

  renderEmailInvitations(emailInvitations) {
    if (!emailInvitations.length) {
      return null;
    }

    return (
      <div className='group-subsection'>
        <div className='group-subsection-title'>Pending email invitations</div>
        {emailInvitations.map(invitation => (
          <div className='group-row' key={invitation.id}>
            <div className='group-row-main'>
              <div className='group-row-name'>{invitation.email}</div>
              <div className='group-row-description'>
                Invited {formatShortDate(invitation.createdAt)}
              </div>
            </div>
            <div className='group-row-actions'>
              <Button
                caption='Resend'
                buttonStyle='secondary'
                isFitContent={true}
                isAllScreens={true}
                isSmall={true}
                isEnabled={!this.state.inviteSending}
                onClick={() => this.sendInviteEmail(invitation.email)}
              />
              <Button
                caption='Revoke'
                buttonStyle='warning'
                isFitContent={true}
                isAllScreens={true}
                isSmall={true}
                onClick={() => this.handleRevokeInvitation(invitation.id)}
              />
            </div>
          </div>
        ))}
      </div>
    );
  }

  renderLinkInvitations(linkInvitations) {
    return (
      <div className='group-subsection'>
        <div className='group-subsection-title'>Direct invite links</div>
        <div className='group-link-form'>
          <div className='group-link-expiry'>
            <DropdownInput
              selectedValue={this.state.linkExpiry}
              labelText='Link expires:'
              inputName='linkExpiry'
              options={LINK_EXPIRY_OPTIONS}
              noSort={true}
              onChangeFunc={this.handleInputChange}
            />
          </div>
          <Button
            caption={this.state.linkSending ? 'Creating...' : 'Create invite link'}
            buttonStyle='primary'
            isFitContent={true}
            isAllScreens={true}
            isEnabled={!this.state.linkSending}
            onClick={this.handleCreateLink}
          />
        </div>

        {linkInvitations.length > 0 && (
          <div>
            {linkInvitations.map(invitation => (
              <div className='group-row group-link-row' key={invitation.id}>
                <div className='group-row-main'>
                  <div className='group-row-name'>
                    Link created {formatShortDate(invitation.createdAt)}
                  </div>
                  <div className='group-row-description'>
                    Expires: {formatExpiry(invitation.expiresAt)}
                  </div>
                  {invitation.url ? (
                    <div className='group-created-link-row group-link-row-input'>
                      <input
                        className='group-link-input'
                        type='text'
                        readOnly={true}
                        value={invitation.url}
                        onFocus={event => event.target.select()}
                      />
                      <Button
                        caption={this.state.copiedInvitationId === invitation.id
                          ? 'Copied'
                          : 'Copy link'}
                        buttonStyle='secondary'
                        isFitContent={true}
                        isAllScreens={true}
                        isSmall={true}
                        onClick={() => this.handleCopyLink(invitation)}
                      />
                    </div>
                  ) : (
                    <div className='group-row-description'>
                      This older link cannot be displayed. Create a new link to get a copyable URL.
                    </div>
                  )}
                </div>
                <div className='group-row-actions'>
                  <Button
                    caption='Revoke'
                    buttonStyle='warning'
                    isFitContent={true}
                    isAllScreens={true}
                    isSmall={true}
                    onClick={() => this.handleRevokeInvitation(invitation.id)}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  renderInvitations() {
    if (!this.isAdmin()) {
      return null;
    }
    const invitations = this.state.detail.invitations || [];
    const emailInvitations = invitations.filter(invitation => invitation.type === 'email');
    const linkInvitations = invitations.filter(invitation => invitation.type === 'link');

    return (
      <Section>
        <SectionTitle>Invitations</SectionTitle>
        <div className='group-invite-section'>
          {this.state.inviteFeedback && (
            <Notice
              type={this.state.inviteFeedback.type}
              text={this.state.inviteFeedback.text}
              isPadded={false}
            />
          )}
          {this.renderEmailInvitationForm()}
          {this.renderEmailInvitations(emailInvitations)}
          {this.renderLinkInvitations(linkInvitations)}
        </div>
      </Section>
    );
  }

  render() {
    if (this.state.loadingError) {
      return this.renderError();
    }
    if (!this.state.detail) {
      return this.renderLoader();
    }

    const detail = this.state.detail;
    const isAdmin = this.isAdmin();

    return (
      <View onStoreModified={this.handleStoreModified} error={this.state.loadingError}>
        <MobileTopMenu
          leftButtonCaption='Back'
          rightButtonCaption={isAdmin ? 'Edit' : ''}
          onLeftClick={navigationService.goToPilotView}
          onRightClick={isAdmin ? this.handleEditClick : undefined}
        />
        {this.renderNavigationMenu()}

        {this.state.actionError && (
          <Notice
            type='error'
            text={this.state.actionError.message}
            isPadded={true}
          />
        )}

        <Section onEditClick={isAdmin ? this.handleEditClick : undefined}>
          <BreadCrumbs
            elements={[
              <AppLink href='/pilot'>Pilot</AppLink>,
              detail.group.name
            ]}
          />
          <SectionTitle>{detail.group.name}</SectionTitle>
          {detail.group.description && (
            <div className='group-description'>{detail.group.description}</div>
          )}
          <div className='group-info-meta'>
            <span className={`group-role-badge${isAdmin ? ' x-admin' : ''}`}>
              {isAdmin ? 'You are an admin' : 'You are a member'}
            </span>
          </div>
          {isAdmin && (
            <div className='group-danger-row'>
              <Button
                caption='Delete group'
                buttonStyle='warning'
                isFitContent={true}
                isAllScreens={true}
                onClick={this.handleDeleteGroup}
              />
            </div>
          )}
        </Section>

        {this.renderMembers()}
        {this.renderInvitations()}

        {this.state.showEditModal && (
          <GroupEditModal
            group={detail.group}
            onClose={this.handleCloseEditModal}
            onSaved={this.handleEditSaved}
          />
        )}
      </View>
    );
  }
}


GroupView.propTypes = {
  match: shape({
    params: shape({
      id: string.isRequired
    }).isRequired
  }).isRequired
};
