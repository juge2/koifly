import React from 'react';
import { cleanup, render } from '@testing-library/react';
import { expect } from 'chai';
import Sinon from 'sinon';
import InteractiveMap from '../../src/components/common/maps/interactive-map';
import MapFacade from '../../src/utils/map-facade';
import StaticMap from '../../src/components/common/maps/static-map';
import TrackMap from '../../src/components/common/maps/track-map';


function createFacade() {
  const facade = {
    createMap: Sinon.spy(),
    createFlightTrack: Sinon.spy(),
    updateFlightOverlays: Sinon.spy(),
    updateXcOverlay: Sinon.spy(),
    updateNoteMarkers: Sinon.spy(),
    updateMediaMarkers: Sinon.spy(),
    createMarker: Sinon.spy(),
    createInfowindow: Sinon.spy(),
    bindMarkerAndInfowindow: Sinon.spy(),
    addSearchBarControl: Sinon.spy(),
    destroyMap: Sinon.spy()
  };
  return facade;
}


function flushPromises() {
  return new Promise(resolve => setTimeout(resolve, 0));
}


describe('2D map cleanup', () => {
  afterEach(() => {
    cleanup();
    Sinon.restore();
  });

  it('destroys the track map facade on unmount', async () => {
    const facade = createFacade();
    Sinon.stub(MapFacade, 'createPromise').resolves(facade);
    const { unmount } = render(
      <TrackMap trackCoords={[{ lat: 45, lng: 10 }, { lat: 45.01, lng: 10.01 }]}/>
    );
    await flushPromises();
    expect(facade.createMap.calledOnce).to.equal(true);

    unmount();
    expect(facade.destroyMap.calledOnce).to.equal(true);
  });

  it('destroys the static map facade on unmount', async () => {
    const facade = createFacade();
    Sinon.stub(MapFacade, 'createPromise').resolves(facade);
    const { unmount } = render(<StaticMap sites={[]}/>);
    await flushPromises();
    expect(facade.createMap.calledOnce).to.equal(true);

    unmount();
    expect(facade.destroyMap.calledOnce).to.equal(true);
  });

  it('destroys the interactive picker map facade on unmount', async () => {
    const facade = createFacade();
    Sinon.stub(MapFacade, 'createPromise').resolves(facade);
    const { unmount } = render(
      <InteractiveMap onDataApply={() => {}} onMapClose={() => {}}/>
    );
    await flushPromises();
    expect(facade.createMap.calledOnce).to.equal(true);

    unmount();
    expect(facade.destroyMap.calledOnce).to.equal(true);
  });
});
