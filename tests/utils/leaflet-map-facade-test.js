import { expect } from 'chai';
import Sinon from 'sinon';
import L from 'leaflet';
import LeafletMapFacade, { formatNominatimAddress } from '../../src/utils/leaflet-map-facade';


describe('formatNominatimAddress', () => {
  it('formats region, state and country', () => {
    expect(formatNominatimAddress({
      county: 'Upper Bavaria',
      state: 'Bavaria',
      country: 'Germany'
    })).to.equal('Upper Bavaria, Bavaria, Germany');
  });

  it('falls back to the city when there is no county', () => {
    expect(formatNominatimAddress({
      city: 'Munich',
      state: 'Bavaria',
      country: 'Germany'
    })).to.equal('Munich, Bavaria, Germany');
  });

  it('does not repeat the same value', () => {
    expect(formatNominatimAddress({
      city: 'Vancouver',
      state: 'Vancouver',
      country: 'Canada'
    })).to.equal('Vancouver, Canada');
  });

  it('returns the unknown address marker when nothing is available', () => {
    expect(formatNominatimAddress({})).to.equal('unknown address');
  });
});


describe('LeafletMapFacade map styles', () => {
  afterEach(() => {
    Sinon.restore();
  });

  it('replaces the tile layer and remembers the selected style', () => {
    const firstLayer = { addTo: Sinon.stub().returnsThis() };
    const secondLayer = { addTo: Sinon.stub().returnsThis() };
    const tileLayerStub = Sinon.stub(L, 'tileLayer');
    tileLayerStub.onFirstCall().returns(firstLayer);
    tileLayerStub.onSecondCall().returns(secondLayer);

    const facade = new LeafletMapFacade();
    facade.map = {
      removeLayer: Sinon.spy()
    };
    facade.bottomControls = {
      select: { value: 'map' }
    };

    facade.setMapType('map', false);
    facade.setMapType('satellite');

    expect(tileLayerStub.callCount).to.equal(2);
    expect(tileLayerStub.secondCall.args[0]).to.contain('World_Imagery');
    expect(facade.map.removeLayer.calledOnceWithExactly(firstLayer)).to.equal(true);
    expect(secondLayer.addTo.calledOnceWithExactly(facade.map)).to.equal(true);
    expect(facade.mapType).to.equal('satellite');
    expect(facade.bottomControls.select.value).to.equal('satellite');
  });
});
