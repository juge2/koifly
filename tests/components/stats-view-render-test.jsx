/* eslint-disable no-unused-expressions */
import React from 'react';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { expect } from 'chai';
import Sinon from 'sinon';
import chartService from '../../src/services/chart-service';
import dataService from '../../src/services/data-service';
import PilotModel from '../../src/models/pilot';
import StatsView from '../../src/components/stats-views/stats-view';
import uiStateService from '../../src/services/ui-state-service';
import { aggregateFlightsStats } from '../../src/utils/stats-aggregation';

describe('StatsView render', () => {
  let originalStore;

  beforeEach(() => {
    originalStore = dataService.store;
    uiStateService.reset();
  });

  afterEach(() => {
    cleanup();
    dataService.store = originalStore;
    uiStateService.reset();
    Sinon.restore();
  });

  it('renders the default pane grid with chart data', function() {
    // eslint-disable-next-line no-invalid-this
    this.timeout(5000);
    dataService.store = Object.assign({}, originalStore, {
      pilot: { id: 100, userName: 'Pilot', altitudeUnit: 'meters', distanceUnit: 'kilometers' }
    });
    Sinon.stub(PilotModel, 'getEmailVerificationNoticeStatus').returns(false);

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
      pilotName: 'Pilot',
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
    expect(container.querySelectorAll('.stats-pane-summary')).to.have.lengthOf(8);
    expect(container.querySelectorAll('.stats-pane-aggregation')).to.have.lengthOf(4);
    expect(container.querySelectorAll('.stats-pane-summary-button')).to.have.lengthOf(16);

    const overlayButton = container.querySelector('.stats-pane-summary-button');
    fireEvent.click(overlayButton);
    expect(overlayButton.classList.contains('x-active')).to.equal(true);
    expect(uiStateService.getSetting('statsPaneOverlays')).to.deep.equal({
      flightCountByTime: [ 'sum' ]
    });
    expect(container.querySelectorAll('.stats-filter-chip')).to.have.lengthOf(4);
    const toolbarButtons = Array.from(container.querySelectorAll('.stats-grid-toolbar button'));
    expect(toolbarButtons.map(button => {
      if (button.classList.contains('stats-add-pane-button')) {
        return 'add';
      }
      if (button.classList.contains('view-presets-button')) {
        return 'views';
      }
      if (button.classList.contains('stats-reset-layout-button')) {
        return 'reset';
      }
      return button.className;
    })).to.deep.equal(['add', 'views', 'reset']);
    expect(container.querySelector('.stats-reset-layout-button').title).to.contain('default layout');
    expect(container.textContent).to.not.contain('Click a chart segment');
  });
});
