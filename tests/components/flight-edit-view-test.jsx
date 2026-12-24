/* eslint-disable no-unused-expressions, no-undef */
'use strict';
import { expect } from 'chai';
import FlightEditView from '../../src/components/flight-views/flight-edit-view';


function createViewWithItem(item) {
  const view = new FlightEditView();
  view.state = { item };
  view.setState = changes => {
    view.state = Object.assign(
      {},
      view.state,
      typeof changes === 'function' ? changes(view.state) : changes
    );
  };
  return view;
}


describe('FlightEditView track handling', () => {
  it('clears the track and its file name on explicit removal', () => {
    const view = createViewWithItem({
      igc: 'existing igc',
      igcFileName: 'existing.igc'
    });

    view.handleFlightTrackData();

    expect(view.state.item.igc).to.equal(null);
    expect(view.state.item.igcFileName).to.equal(null);
  });

  it('ignores malformed track data instead of clearing the existing track', () => {
    const item = {
      igc: 'existing igc',
      igcFileName: 'existing.igc'
    };
    const view = createViewWithItem(item);

    view.handleFlightTrackData(null, null, null);
    view.handleFlightTrackData({}, 'new igc', 'new.igc');
    view.handleFlightTrackData({ flightPoints: [] }, 'new igc', 'new.igc');

    expect(view.state.item).to.equal(item);
    expect(view.state.item.igc).to.equal('existing igc');
    expect(view.state.item.igcFileName).to.equal('existing.igc');
  });
});
