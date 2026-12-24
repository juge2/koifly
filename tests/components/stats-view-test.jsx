/* eslint-disable */
import { expect } from 'chai';
import sinon from 'sinon';
import StatsView from '../../src/components/stats-views/stats-view';
import BuddyModel from '../../src/models/buddy';
import dataService from '../../src/services/data-service';

describe('StatsView pilot filter', () => {
  afterEach(() => {
    sinon.restore();
  });

  const newView = () => new StatsView({});

  it('returns null options when there are no accepted buddies', () => {
    sinon.stub(BuddyModel, 'getListOutput').returns({ accepted: [] });

    const view = newView();

    expect(view.getPilotOptions()).to.equal(null);
  });

  it('returns own pilot and accepted buddies as options', () => {
    sinon.stub(BuddyModel, 'getListOutput').returns({
      accepted: [
        { otherPilot: { id: 2, userName: 'Pilot Two', email: 'two@example.com' } }
      ]
    });
    sinon.stub(dataService, 'store').value({ pilot: { id: 1, userName: null, email: 'one@example.com' } });

    const view = newView();
    const options = view.getPilotOptions();

    expect(options).to.deep.equal([
      { value: 1, text: 'one@example.com' },
      { value: 2, text: 'Pilot Two' }
    ]);
  });
});

describe('StatsView chart data', () => {
  it('uses category indexes for year buckets in the max altitude bubble chart', () => {
    const view = new StatsView({});
    view.state = {
      selectedSiteId: null,
      selectedYear: null,
      selectedMonth: null,
      selectedPilotId: null,
      flightStats: {
        years: [ 2025, 2026 ],
        bySite: [
          {
            siteId: 1,
            siteName: 'Alpha',
            siteColor: '#f00',
            totalFlightNum: 2,
            totalAirtime: 60,
            yearly: {
              2025: {
                totalFlightNum: 1,
                totalAirtime: 30,
                maxAltBuckets: [
                  { from: 900, to: 1100, mid: 1000, flightIds: [ 10 ] }
                ],
                monthly: {}
              },
              2026: {
                totalFlightNum: 1,
                totalAirtime: 30,
                maxAltBuckets: [
                  { from: 1000, to: 1200, mid: 1100, flightIds: [ 11 ] }
                ],
                monthly: {}
              }
            }
          }
        ]
      }
    };

    const data = view.getChartData();
    expect(data.maxAltitudeBubble[0].data.map(point => point.x))
      .to.deep.equal([ 0, 1 ]);
  });
});
