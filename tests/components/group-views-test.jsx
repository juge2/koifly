/* eslint-disable no-unused-expressions */
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { expect } from 'chai';
import Sinon from 'sinon';
import dataService from '../../src/services/data-service';
import errorTypes from '../../src/errors/error-types';
import GroupInviteView from '../../src/components/group-views/group-invite-view';
import GroupListSection from '../../src/components/group-views/group-list-section';
import GroupModel from '../../src/models/group';
import GroupView from '../../src/components/group-views/group-view';
import navigationService from '../../src/services/navigation-service';
import PilotModel from '../../src/models/pilot';
import * as clipboard from '../../src/utils/clipboard';


function flushPromises() {
  return new Promise(resolve => setTimeout(resolve, 0));
}


const sampleGroup = {
  id: 5,
  name: 'Club',
  description: 'Local pilots',
  role: 'admin',
  memberCount: 2,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z'
};

const sampleDetail = {
  group: sampleGroup,
  members: [
    {
      id: 30,
      pilotId: 1,
      userName: 'Alice',
      email: 'alice@example.com',
      role: 'admin',
      joinedAt: '2026-01-01T00:00:00.000Z'
    },
    {
      id: 31,
      pilotId: 2,
      userName: 'Bob',
      email: 'bob@example.com',
      role: 'member',
      joinedAt: '2026-01-02T00:00:00.000Z'
    }
  ],
  invitations: [
    {
      id: 40,
      type: 'email',
      email: 'carol@example.com',
      createdAt: '2026-01-03T00:00:00.000Z',
      expiresAt: null
    },
    {
      id: 41,
      type: 'link',
      selector: 'linkSel',
      url: 'http://www.example.com/groups/invite/linkSel/linkVer',
      createdAt: '2026-01-04T00:00:00.000Z',
      expiresAt: '2026-02-03T00:00:00.000Z'
    }
  ]
};


describe('GroupListSection', () => {
  let originalPilot;

  beforeEach(() => {
    originalPilot = dataService.store.pilot;
    dataService.store.pilot = { id: 1, email: 'alice@example.com' };
    Sinon.stub(PilotModel, 'getEmailVerificationNoticeStatus').returns(false);
    Sinon.stub(window, 'scrollTo');
  });

  afterEach(() => {
    cleanup();
    dataService.store.pilot = originalPilot;
    Sinon.restore();
  });

  it('renders groups and accepts pending invitations', async () => {
    const response = {
      groups: [ sampleGroup ],
      pendingInvitations: [ {
        id: 9,
        group: { id: 7, name: 'Friends', description: '' },
        inviter: { id: 2, userName: 'Bob', email: 'bob@example.com' },
        createdAt: '2026-01-05T00:00:00.000Z'
      } ]
    };
    Sinon.stub(GroupModel, 'loadList').resolves(response);
    Sinon.stub(GroupModel, 'getListOutput').returns(response);
    const acceptStub = Sinon.stub(GroupModel, 'acceptInvitation').resolves({
      group: { id: 7 }
    });
    const goToGroup = Sinon.stub(navigationService, 'goToGroupView');

    const { container, getByText } = render(<GroupListSection/>);
    await flushPromises();

    expect(getByText('Club')).to.be.ok;
    expect(getByText('Friends')).to.be.ok;
    expect(container.textContent).to.contain('Invited by Bob');

    const acceptButton = Array.from(container.querySelectorAll('input[type="button"]'))
      .find(button => button.value === 'Accept');
    fireEvent.click(acceptButton);
    await flushPromises();

    expect(acceptStub.calledOnceWithExactly({ invitationId: 9 })).to.equal(true);
    expect(goToGroup.calledOnceWithExactly(7)).to.equal(true);
  });

  it('creates a group from the modal', async () => {
    const response = { groups: [], pendingInvitations: [] };
    Sinon.stub(GroupModel, 'loadList').resolves(response);
    Sinon.stub(GroupModel, 'getListOutput').returns(response);
    const createStub = Sinon.stub(GroupModel, 'createGroup').resolves({
      group: { id: 5, name: 'Club', role: 'admin' }
    });
    const goToGroup = Sinon.stub(navigationService, 'goToGroupView');

    const { container, getByText } = render(<GroupListSection/>);
    await flushPromises();

    fireEvent.click(getByText('Add Group'));
    const nameInput = container.querySelector('.modal input[type="text"]');
    fireEvent.change(nameInput, { target: { value: 'Club' } });
    const description = container.querySelector('.modal textarea');
    fireEvent.change(description, { target: { value: 'Local pilots' } });
    fireEvent.click(getByText('Save'));
    await flushPromises();

    expect(createStub.calledOnceWithExactly('Club', 'Local pilots')).to.equal(true);
    expect(goToGroup.calledOnceWithExactly(5)).to.equal(true);
  });
});


describe('GroupView', () => {
  let originalPilot;

  beforeEach(() => {
    originalPilot = dataService.store.pilot;
    dataService.store.pilot = { id: 1, email: 'alice@example.com' };
    Sinon.stub(PilotModel, 'getEmailVerificationNoticeStatus').returns(false);
    Sinon.stub(window, 'scrollTo');
  });

  afterEach(() => {
    cleanup();
    dataService.store.pilot = originalPilot;
    Sinon.restore();
  });

  it('shows admin management sections and invites members by email', async () => {
    const getDetail = Sinon.stub(GroupModel, 'getDetail').resolves(sampleDetail);
    const inviteStub = Sinon.stub(GroupModel, 'inviteByEmail').resolves({
      emailSent: true
    });

    const { container, getByText } = render(
      <GroupView match={{ params: { id: '5' } }}/>
    );
    await flushPromises();

    expect(getByText('Local pilots')).to.be.ok;
    expect(container.textContent).to.contain('Pending email invitations');
    expect(container.textContent).to.contain('carol@example.com');

    const emailInput = container.querySelector('input[type="email"]');
    fireEvent.change(emailInput, { target: { value: 'dave@example.com' } });
    fireEvent.click(getByText('Send invite'));
    await flushPromises();

    expect(inviteStub.calledOnceWithExactly('5', 'dave@example.com')).to.equal(true);
    expect(getDetail.calledTwice).to.equal(true);
    expect(container.textContent).to.contain('Invitation sent');
  });

  it('keeps existing invite links visible with a copy button', async () => {
    Sinon.stub(GroupModel, 'getDetail').resolves(sampleDetail);
    const copyStub = Sinon.stub(clipboard, 'copyTextToClipboard').resolves(true);
    const createLink = Sinon.stub(GroupModel, 'createInviteLink').resolves({
      invitation: {
        id: 42,
        url: 'http://www.example.com/groups/invite/sel/ver',
        expiresAt: '2026-02-01T00:00:00.000Z'
      }
    });

    const { container, getByText } = render(
      <GroupView match={{ params: { id: '5' } }}/>
    );
    await flushPromises();

    const linkInput = container.querySelector('.group-link-input');
    expect(linkInput.value).to.equal('http://www.example.com/groups/invite/linkSel/linkVer');

    fireEvent.click(getByText('Copy link'));
    await flushPromises();
    expect(copyStub.calledOnceWithExactly(
      'http://www.example.com/groups/invite/linkSel/linkVer'
    )).to.equal(true);
    expect(getByText('Copied')).to.be.ok;

    fireEvent.click(getByText('Create invite link'));
    await flushPromises();
    expect(createLink.calledOnceWithExactly('5', 7)).to.equal(true);
    expect(container.querySelector('.group-link-input').value)
      .to.equal('http://www.example.com/groups/invite/linkSel/linkVer');
  });

  it('hides invitation and admin controls for regular members', async () => {
    const memberDetail = Object.assign({}, sampleDetail, {
      group: Object.assign({}, sampleGroup, { role: 'member' }),
      invitations: []
    });
    Sinon.stub(GroupModel, 'getDetail').resolves(memberDetail);

    const { queryByText } = render(
      <GroupView match={{ params: { id: '5' } }}/>
    );
    await flushPromises();

    expect(queryByText('Delete group')).to.equal(null);
    expect(queryByText('Invitations')).to.equal(null);
    expect(queryByText('Make admin')).to.equal(null);
    expect(queryByText('Leave group')).to.be.ok;
  });
});


describe('GroupInviteView', () => {
  let originalPilot;

  beforeEach(() => {
    originalPilot = dataService.store.pilot;
    Sinon.stub(PilotModel, 'getEmailVerificationNoticeStatus').returns(false);
  });

  afterEach(() => {
    cleanup();
    dataService.store.pilot = originalPilot;
    Sinon.restore();
  });

  it('shows group details and accepts an invitation', async () => {
    dataService.store.pilot = { id: 1, email: 'alice@example.com' };
    Sinon.stub(GroupModel, 'getInvitationInfo').resolves({
      group: { id: 5, name: 'Club', description: 'Local pilots' },
      invitation: { id: 10, type: 'link', email: null },
      inviter: { id: 2, userName: 'Bob', email: 'bob@example.com' },
      alreadyMember: false
    });
    const acceptStub = Sinon.stub(GroupModel, 'acceptInvitation').resolves({
      group: { id: 5 }
    });
    const goToGroup = Sinon.stub(navigationService, 'goToGroupView');

    const { getByText } = render(
      <GroupInviteView
        match={{ params: { selector: 'sel', verifier: 'ver' } }}
        location={{ search: '' }}
      />
    );
    await flushPromises();

    expect(getByText('Club')).to.be.ok;
    expect(getByText('Invited by Bob')).to.be.ok;

    fireEvent.click(getByText('Accept invitation'));
    await flushPromises();

    expect(acceptStub.calledOnceWithExactly({
      selector: 'sel',
      verifier: 'ver'
    })).to.equal(true);
    expect(goToGroup.calledOnceWithExactly(5)).to.equal(true);
  });

  it('redirects unauthenticated signup invite links through signup and remembers the path', async () => {
    dataService.store.pilot = {
      error: { type: errorTypes.AUTHENTICATION_ERROR }
    };
    const setReturnPath = Sinon.stub(navigationService, 'setReturnPath');
    const goToSignup = Sinon.stub(navigationService, 'goToSignup');
    const infoStub = Sinon.stub(GroupModel, 'getInvitationInfo');

    render(
      <GroupInviteView
        match={{ params: { selector: 'sel', verifier: 'ver' } }}
        location={{ search: '?signup=1' }}
      />
    );
    await flushPromises();

    expect(setReturnPath.calledOnceWithExactly(
      '/groups/invite/sel/ver?signup=1'
    )).to.equal(true);
    expect(goToSignup.calledOnce).to.equal(true);
    expect(infoStub.called).to.equal(false);
  });
});
