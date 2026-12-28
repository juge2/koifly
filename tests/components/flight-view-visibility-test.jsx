import { expect } from 'chai';
import FlightView from '../../src/components/flight-views/flight-view';
import uiStateService from '../../src/services/ui-state-service';


describe('FlightView visibility label', () => {
  afterEach(() => {
    uiStateService.reset();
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
      .to.equal('Public (anyone with link)');
  });
});
