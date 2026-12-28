import { expect } from 'chai';
import Sinon from 'sinon';
import FlightModel from '../../src/models/flight';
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
      latLng: { lat: 45, lng: 10 }
    },
    {
      id: 2,
      name: 'Beta',
      location: 'South',
      launchAltitude: 500,
      launchType: 'winch',
      tags: [],
      latLng: { lat: 44, lng: 9 }
    }
  ];
}


describe('SiteListMapView filtering', () => {
  beforeEach(() => {
    uiStateService.reset();
    Sinon.stub(FlightModel, 'getFlightsByPilot').returns([
      { id: 10, siteId: 1 }
    ]);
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

  it('honors the saved site list filters', () => {
    uiStateService.setSetting('siteListFilters', { flownByMe: 'Flown' });
    const view = createMapView();

    view.handleStoreModified();

    expect(view.state.items.map(site => site.id)).to.deep.equal([ 1 ]);
    expect(view.state.items[0].flownByMe).to.equal('Flown');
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
