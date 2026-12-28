import { expect } from 'chai';
import FlightView from '../../src/components/flight-views/flight-view';
import uiStateService from '../../src/services/ui-state-service';


describe('FlightView visibility label', () => {
  let originalLocalStorage;

  beforeEach(() => {
    originalLocalStorage = global.localStorage;
    global.localStorage = {
      getItem: key => (
        key === 'koifly-last-flight-list' ? JSON.stringify([9, 10, 11]) : null
      ),
      setItem: () => {},
      removeItem: () => {}
    };
  });

  afterEach(() => {
    uiStateService.reset();
    global.localStorage = originalLocalStorage;
  });

  it('enables next/prev navigation on public flight pages only when allowed', () => {
    const publicView = new FlightView({
      isPublicMode: true,
      isNavigationEnabled: false,
      publicItem: { id: 10 },
      match: { params: { id: '10' } }
    });
    expect(publicView.getNavigationState()).to.deep.equal({
      isAvailable: false,
      hasPrev: false,
      hasNext: false
    });

    const sharedView = new FlightView({
      isPublicMode: true,
      isNavigationEnabled: true,
      publicItem: { id: 10 },
      match: { params: { id: '10' } }
    });
    expect(sharedView.getNavigationState()).to.deep.equal({
      isAvailable: true,
      hasPrev: true,
      hasNext: true
    });
  });

  it('shows visibility and selected group names', () => {
    const view = new FlightView();
    view.props = { match: { params: { id: '10' } } };
    view.state.groups = [
      { id: 5, name: 'Club' },
      { id: 6, name: 'Friends' }
    ];

    expect(view.getVisibilityLabel({ visibility: 'me' })).to.equal('Me only');
    expect(view.getVisibilityLabel({
      visibility: 'groups',
      groupIds: [5, 6]
    })).to.equal('Groups: Club, Friends');
    expect(view.getVisibilityLabel({
      visibility: 'groups',
      groupIds: []
    })).to.equal('Groups');
    expect(view.getVisibilityLabel({ visibility: 'public' }))
      .to.equal('Public');
  });
});
