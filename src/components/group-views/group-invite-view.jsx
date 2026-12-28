import React from 'react';
import { shape, string } from 'prop-types';
import Button from '../common/buttons/button';
import ErrorBox from '../common/notice/error-box';
import GroupModel from '../../models/group';
import MobileTopMenu from '../common/menu/mobile-top-menu';
import NavigationMenu from '../common/menu/navigation-menu';
import navigationService from '../../services/navigation-service';
import Notice from '../common/notice/notice';
import PilotModel from '../../models/pilot';
import Section from '../common/section/section';
import SectionLoader from '../common/section/section-loader';
import SectionTitle from '../common/section/section-title';
import View from '../common/view';

require('./group-views.less');


export default class GroupInviteView extends React.Component {
  constructor() {
    super();
    this.state = {
      info: null,
      loadingError: null,
      actionError: null,
      isPilotLoading: true,
      isLoadingInfo: true,
      isAccepting: false
    };
    this.hasRedirected = false;
    this.hasRequestedInfo = false;

    this.handleStoreModified = this.handleStoreModified.bind(this);
    this.loadInvitation = this.loadInvitation.bind(this);
    this.handleAccept = this.handleAccept.bind(this);
    this.handleDecline = this.handleDecline.bind(this);
  }

  handleStoreModified() {
    const pilot = PilotModel.getStoreContent();
    if (pilot === null) {
      if (!this.state.isPilotLoading) {
        this.setState({ isPilotLoading: true });
      }
      return;
    }

    if (!pilot || pilot.error) {
      this.redirectToAuth();
      return;
    }

    if (this.state.isPilotLoading) {
      this.setState({ isPilotLoading: false });
    }

    if (!this.hasRequestedInfo) {
      this.hasRequestedInfo = true;
      this.loadInvitation();
    }
  }

  handleAccept() {
    if (this.state.isAccepting) {
      return;
    }
    const { selector, verifier } = this.props.match.params;
    this.setState({ isAccepting: true, actionError: null });
    GroupModel.acceptInvitation({ selector, verifier })
      .then(response => {
        this.setState({ isAccepting: false });
        if (response && response.group && response.group.id) {
          navigationService.goToGroupView(response.group.id);
        } else {
          navigationService.goToPilotView();
        }
      })
      .catch(error => {
        this.setState({ isAccepting: false, actionError: error });
      });
  }

  handleDecline() {
    if (this.state.info && this.state.info.invitation.type === 'email') {
      GroupModel.declineInvitation(this.state.info.invitation.id)
        .then(() => navigationService.goToPilotView())
        .catch(error => this.setState({ actionError: error }));
      return;
    }
    navigationService.goToPilotView();
  }

  loadInvitation() {
    const { selector, verifier } = this.props.match.params;
    this.setState({ isLoadingInfo: true, loadingError: null });
    GroupModel.getInvitationInfo(selector, verifier)
      .then(info => {
        this.setState({
          info,
          isLoadingInfo: false,
          loadingError: null
        });
      })
      .catch(error => {
        this.setState({
          isLoadingInfo: false,
          loadingError: error
        });
      });
  }

  redirectToAuth() {
    if (this.hasRedirected) {
      return;
    }
    this.hasRedirected = true;
    const { selector, verifier } = this.props.match.params;
    const search = (this.props.location && this.props.location.search) || '';
    const isSignup = /(?:^|[?&])signup=1(?:&|$)/.test(search);
    const path = `/groups/invite/${encodeURIComponent(selector)}/${encodeURIComponent(verifier)}${isSignup ? '?signup=1' : ''}`;
    navigationService.setReturnPath(path);
    if (isSignup) {
      navigationService.goToSignup();
    } else {
      navigationService.goToLogin();
    }
  }

  renderNavigationMenu() {
    return <NavigationMenu currentView={PilotModel.getModelKey()}/>;
  }

  renderSimpleLayout(children) {
    return (
      <View onStoreModified={this.handleStoreModified} error={this.state.loadingError}>
        <MobileTopMenu header='Group invitation'/>
        {this.renderNavigationMenu()}
        {children}
      </View>
    );
  }

  render() {
    if (this.state.loadingError) {
      return this.renderSimpleLayout(
        <ErrorBox error={this.state.loadingError} onTryAgain={this.loadInvitation}/>
      );
    }

    if (this.state.isPilotLoading || this.state.isLoadingInfo || !this.state.info) {
      return this.renderSimpleLayout(<SectionLoader/>);
    }

    const info = this.state.info;
    const inviterName = info.inviter
      ? info.inviter.userName || info.inviter.email
      : '';

    return (
      <View onStoreModified={this.handleStoreModified} error={this.state.loadingError}>
        <MobileTopMenu
          header='Group invitation'
          leftButtonCaption='Pilot'
          onLeftClick={navigationService.goToPilotView}
        />
        {this.renderNavigationMenu()}

        {this.state.actionError && (
          <Notice type='error' text={this.state.actionError.message} isPadded={true}/>
        )}

        <Section>
          <SectionTitle>{info.group.name}</SectionTitle>
          {info.group.description && (
            <div className='group-description'>{info.group.description}</div>
          )}
          {inviterName && (
            <div className='group-invite-meta'>Invited by {inviterName}</div>
          )}

          {info.alreadyMember ? (
            <div className='group-invite-actions'>
              <Notice
                type='success'
                text='You are already a member of this group'
                isPadded={false}
              />
              <Button
                caption='Open group'
                buttonStyle='primary'
                isFitContent={true}
                isAllScreens={true}
                onClick={() => navigationService.goToGroupView(info.group.id)}
              />
            </div>
          ) : (
            <div className='group-invite-actions'>
              <Button
                caption={this.state.isAccepting ? 'Joining...' : 'Accept invitation'}
                buttonStyle='primary'
                isFitContent={true}
                isAllScreens={true}
                isEnabled={!this.state.isAccepting}
                onClick={this.handleAccept}
              />
              <Button
                caption='Decline'
                buttonStyle='secondary'
                isFitContent={true}
                isAllScreens={true}
                onClick={this.handleDecline}
              />
            </div>
          )}
        </Section>
      </View>
    );
  }
}


GroupInviteView.propTypes = {
  match: shape({
    params: shape({
      selector: string.isRequired,
      verifier: string.isRequired
    }).isRequired
  }).isRequired,
  location: shape({
    search: string
  })
};
