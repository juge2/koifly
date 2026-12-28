/* eslint-disable no-unused-expressions, no-undef */
'use strict';
import React from 'react';
import { cleanup, render } from '@testing-library/react';
import { expect } from 'chai';
import Sinon from 'sinon';
import BuddyModel from '../../src/models/buddy';
import GroupModel from '../../src/models/group';
import mediaService from '../../src/services/media-service';
import PilotModel from '../../src/models/pilot';
import PilotView from '../../src/components/pilot-views/pilot-view';


describe('PilotView media quota', () => {
  afterEach(() => {
    cleanup();
    Sinon.restore();
  });

  it('shows the media storage quota in the pilot info section', async () => {
    Sinon.stub(PilotModel, 'getPilotOutput').returns({
      email: 'pilot@example.com',
      userName: 'Pilot',
      flightNumTotal: 3,
      airtimeTotal: 60,
      siteNum: 1,
      gliderNum: 1,
      altitudeUnit: 'm',
      distanceUnit: 'km',
      mapProvider: 'osm',
      tagScope: 'global',
      daysSinceLastFlight: 2
    });
    Sinon.stub(PilotModel, 'getEmailVerificationNoticeStatus').returns(false);
    Sinon.stub(BuddyModel, 'getListOutput').returns(null);
    Sinon.stub(GroupModel, 'loadList').resolves({
      groups: [],
      pendingInvitations: []
    });
    Sinon.stub(mediaService, 'fetchQuota').resolves({
      quota: {
        usedBytes: 1024,
        quotaBytes: 2048,
        remainingBytes: 1024
      }
    });

    const { container, getByText } = render(<PilotView/>);
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(getByText('Media storage:')).to.be.ok;
    expect(container.querySelector('[data-testid=media-quota]').textContent)
      .to.contain('1 KB used of 2 KB');
    expect(getByText('Groups')).to.be.ok;
    expect(container.textContent.indexOf('Groups'))
      .to.be.above(container.textContent.indexOf('Settings'));
  });
});
