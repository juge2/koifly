import { expect } from 'chai';
import Sinon from 'sinon';
import SiteListMapView from '../../src/components/site-views/site-list-map-view';
import SiteModel from '../../src/models/site';
import uiStateService from '../../src/services/ui-state-service';


function createMapView() {
  const view = new SiteListMapView();
  view.setState = updater => {
    const changes = typeof updater === 'function' ? updater(view.state) : updater;
    view.state = Object.assign({}, view.state, changes);
  };
  return view;
}


function siteRows() {
  return [
    {
      id: 1,
      name: 'Alpha',
      location: 'North',
      launchAltitude: 1000,
      launchType: 'foot',
      tags: [],
      pilotNames: ['Alice', 'Bob'],
      startCountAll: 5,
      startCountMy: 2,
      latLng: { lat: 45, lng: 10 }
    },
    {
      id: 2,
      name: 'Beta',
      location: 'South',
      launchAltitude: 500,
      launchType: 'winch',
      tags: [],
      pilotNames: [ 'Carol' ],
      startCountAll: 1,
      startCountMy: 0,
      latLng: { lat: 44, lng: 9 }
    }
  ];
}


describe('SiteListMapView filtering', () => {
  beforeEach(() => {
    uiStateService.reset();
    Sinon.stub(SiteModel, 'getListOutput').callsFake(() => siteRows());
  });

  afterEach(() => {
    uiStateService.reset();
    Sinon.restore();
  });

  it('shows all sites when no list filters are active', () => {
    const view = createMapView();

    view.handleStoreModified();

    expect(view.state.items.map(site => site.id)).to.deep.equal([1, 2]);
  });

  it('honors saved pilot filters and keeps rows enriched', () => {
    uiStateService.setSetting('siteListFilters', { pilots: [ 'bob' ] });
    const view = createMapView();

    view.handleStoreModified();

    expect(view.state.items.map(site => site.id)).to.deep.equal([ 1 ]);
    expect(view.state.items[0].pilots).to.equal('Alice, Bob');
  });

  it('honors saved start count filters', () => {
    uiStateService.setSetting('siteListFilters', {
      startCountAll: { from: '2', to: '5' },
      startCountMy: { from: '1', to: '5' }
    });
    const view = createMapView();

    view.handleStoreModified();

    expect(view.state.items.map(site => site.id)).to.deep.equal([ 1 ]);
  });

  it('handles site name and launch type filters', () => {
    uiStateService.setSetting('siteListFilters', {
      name: [ 'Beta' ],
      launchType: [ 'Winch' ]
    });
    const view = createMapView();

    view.handleStoreModified();

    expect(view.state.items.map(site => site.id)).to.deep.equal([ 2 ]);
  });
});
