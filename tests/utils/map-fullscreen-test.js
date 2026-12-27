import { expect } from 'chai';
import Sinon from 'sinon';
import GoogleMapFacade from '../../src/utils/google-map-facade';
import LeafletMapFacade from '../../src/utils/leaflet-map-facade';


function createMapElement(insideFlightMap) {
  const wrapper = document.createElement('div');
  const mapEl = document.createElement('div');
  if (insideFlightMap) {
    wrapper.className = 'flight-map-with-controls';
    wrapper.appendChild(mapEl);
    document.body.appendChild(wrapper);
  } else {
    document.body.appendChild(mapEl);
  }
  mapEl.requestFullscreen = Sinon.spy();
  wrapper.requestFullscreen = Sinon.spy();
  return { wrapper, mapEl };
}


describe('2D map fullscreen target', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    Sinon.restore();
  });

  it('fullscreens the flight map wrapper so overlays stay visible for Google Maps', () => {
    const { wrapper, mapEl } = createMapElement(true);
    const facade = Object.create(GoogleMapFacade.prototype);
    facade.map = { getDiv: () => mapEl };

    facade.toggleFullscreen();

    expect(wrapper.requestFullscreen.calledOnce).to.equal(true);
    expect(mapEl.requestFullscreen.called).to.equal(false);
  });

  it('fullscreens the flight map wrapper so overlays stay visible for OSM', () => {
    const { wrapper, mapEl } = createMapElement(true);
    const facade = Object.create(LeafletMapFacade.prototype);
    facade.map = { getContainer: () => mapEl };

    facade.toggleFullscreen();

    expect(wrapper.requestFullscreen.calledOnce).to.equal(true);
    expect(mapEl.requestFullscreen.called).to.equal(false);
  });

  it('supports Firefox legacy fullscreen requests', () => {
    const { wrapper, mapEl } = createMapElement(true);
    delete wrapper.requestFullscreen;
    wrapper.mozRequestFullScreen = Sinon.spy();
    const facade = Object.create(LeafletMapFacade.prototype);
    facade.map = { getContainer: () => mapEl };

    facade.toggleFullscreen();

    expect(wrapper.mozRequestFullScreen.calledOnce).to.equal(true);
  });

  it('still fullscreens standalone map containers', () => {
    const { wrapper, mapEl } = createMapElement(false);
    const facade = Object.create(GoogleMapFacade.prototype);
    facade.map = { getDiv: () => mapEl };

    facade.toggleFullscreen();

    expect(wrapper.requestFullscreen.called).to.equal(false);
    expect(mapEl.requestFullscreen.calledOnce).to.equal(true);
  });
});
