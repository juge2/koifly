/* eslint-disable no-unused-expressions, no-undef */
'use strict';
import { expect } from 'chai';
import Sinon from 'sinon';
import FlightDraftService from '../../src/services/flight-draft-service';
import FlightEditView from '../../src/components/flight-views/flight-edit-view';
import FlightModel from '../../src/models/flight';
import navigationService from '../../src/services/navigation-service';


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
  afterEach(() => {
    Sinon.restore();
  });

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


describe('FlightEditView saving and inline notices', () => {
  afterEach(() => {
    Sinon.restore();
  });

  it('opens the new flight after saving without staged media', async () => {
    const view = createViewWithItem({
      date: '2026-01-01',
      igc: 'igc',
      igcFileName: 'flight.igc'
    });
    view.props = { match: { params: {} } };
    view.state.stagedMedia = [];
    view.state.isSaving = false;
    view.state.isUploadingMedia = false;
    view.state.mediaUploadErrors = [];
    view.state.mediaSaveStatus = null;
    Sinon.stub(FlightModel, 'saveItem').resolves({ savedId: 42 });
    const clearDraft = Sinon.stub(FlightDraftService, 'clear');
    const goToItemView = Sinon.stub(navigationService, 'goToItemView');
    const goToListView = Sinon.stub(navigationService, 'goToListView');

    view.handleSubmit();
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(clearDraft.calledOnce).to.equal(true);
    expect(goToItemView.calledOnceWithExactly('flight', 42)).to.equal(true);
    expect(goToListView.called).to.equal(false);
  });

  it('shows server validation errors that have no field details', () => {
    const view = createViewWithItem({ date: '2026-01-01' });
    view.state.processingError = null;
    view.state.isSaving = true;
    view.state.isDeleting = false;

    view.updateProcessingError({
      type: 'validationError',
      message: 'Site you chose does no longer exist'
    });

    expect(view.state.processingError.message).to.equal('Site you chose does no longer exist');
    expect(view.state.isSaving).to.equal(false);
  });

  it('does not scroll to the top when showing the new-site notice inline', () => {
    const view = createViewWithItem(null);
    view.state.showNewSiteNotice = true;
    view.state.takeoffCoords = '45.1 6.2';

    const notice = view.renderNewSiteNotice();

    expect(notice).to.not.equal(null);
    expect(notice.props.isScrollToTopEnabled).to.equal(false);
  });
});
