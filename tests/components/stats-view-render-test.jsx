/* eslint-disable no-unused-expressions */
import React from 'react';
import { cleanup, render } from '@testing-library/react';
import { expect } from 'chai';
import Sinon from 'sinon';
import BuddyModel from '../../src/models/buddy';
import chartService from '../../src/services/chart-service';
import dataService from '../../src/services/data-service';
import PilotModel from '../../src/models/pilot';
import SiteModel from '../../src/models/site';
import StatsView from '../../src/components/stats-views/stats-view';
import { aggregateFlightsStats } from '../../src/utils/stats-aggregation';

describe('StatsView render', () => {
  let originalStore;

  beforeEach(() => {
    originalStore = dataService.store;
  });

  afterEach(() => {
    cleanup();
    dataService.store = originalStore;
    Sinon.restore();
  });

  it('renders the default pane grid with chart data', () => {
    dataService.store = Object.assign({}, originalStore, {
      pilot: { id: 100, userName: 'Pilot', altitudeUnit: 'meters', distanceUnit: 'kilometers' }
    });
    Sinon.stub(PilotModel, 'getEmailVerificationNoticeStatus').returns(false);
    Sinon.stub(BuddyModel, 'getListOutput').returns({ accepted: [] });
    Sinon.stub(SiteModel, 'getSiteValueTextList').returns([]);

    const flight = {
      id: 1,
      date: '2026-01-10',
      dateNum: 20260110,
      year: 2026,
      month: 1,
      day: 10,
      weekday: 6,
      hour: 10,
      siteId: 10,
      siteName: 'Alpha',
      siteSeriesId: '10',
      gliderId: 5,
      gliderName: 'Wing',
      gliderSeriesId: '5',
      pilotId: 100,
      metrics: { flightCount: 1, airtime: 60, maxAltitude: 1000, altitudeAboveLaunch: 500, altitudeGain: 300, xcDistance: 10, thermalGainAvg: 100, thermalGainMax: 200, towClimb: 150, towTime: 30, circleCount: 2, thermalEventCount: 1 }
    };
    const aggregation = aggregateFlightsStats([ flight ]);
    Sinon.stub(chartService, 'getStatsData').returns({
      years: [ 2026 ],
      sites: [ { id: '10', rawId: 10, name: 'Alpha', color: '#f00', launchAltitude: 500 } ],
      gliders: [ { id: '5', rawId: 5, name: 'Wing', color: '#00f' } ],
      totals: aggregation.totals,
      buckets: aggregation.buckets,
      flights: [ flight ]
    });

    const { container } = render(<StatsView/>);
    expect(container.querySelectorAll('.stats-pane')).to.have.lengthOf(8);
    expect(container.querySelectorAll('.stats-grid-layout')).to.have.lengthOf(1);
  });
});
