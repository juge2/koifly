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
    clearSiteMarkers: Sinon.spy(),
    fitBounds: Sinon.spy(),
    recenterMap: Sinon.spy(),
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

  it('zooms the track map to the chart range and restores the full track', async () => {
    const facade = createFacade();
    facade.zoomToFlightTrack = Sinon.spy();
    facade.zoomToFlightTrackRange = Sinon.spy();
    Sinon.stub(MapFacade, 'createPromise').resolves(facade);
    const trackCoords = [{ lat: 45, lng: 10 }, { lat: 45.01, lng: 10.01 }];
    const { rerender } = render(
      <TrackMap trackCoords={trackCoords} trackRange={null}/>
    );
    await flushPromises();

    rerender(
      <TrackMap trackCoords={trackCoords} trackRange={{ startIndex: 0, endIndex: 1 }}/>
    );
    expect(facade.zoomToFlightTrackRange.calledOnceWithExactly(0, 1)).to.equal(true);

    rerender(
      <TrackMap trackCoords={trackCoords} trackRange={null}/>
    );
    expect(facade.zoomToFlightTrack.calledOnce).to.equal(true);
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

  it('updates static map markers and fits bounds for visible sites', async () => {
    const facade = createFacade();
    Sinon.stub(MapFacade, 'createPromise').resolves(facade);
    const firstSites = [
      { id: 1, name: 'A', launchAltitude: 100, altitudeUnit: 'm', coordinates: '', latLng: { lat: 45, lng: 10 } },
      { id: 2, name: 'B', launchAltitude: 200, altitudeUnit: 'm', coordinates: '', latLng: { lat: 46, lng: 11 } }
    ];
    const secondSites = [ firstSites[0] ];

    const { rerender, unmount } = render(
      <StaticMap sites={firstSites} isFitToSites={true}/>
    );
    await flushPromises();

    expect(facade.createMarker.callCount).to.equal(2);
    expect(facade.fitBounds.calledOnce).to.equal(true);
    expect(facade.fitBounds.firstCall.args[0]).to.deep.equal([
      { lat: 45, lng: 10 },
      { lat: 46, lng: 11 }
    ]);

    rerender(<StaticMap sites={secondSites} isFitToSites={true}/>);
    await flushPromises();

    expect(facade.clearSiteMarkers.calledTwice).to.equal(true);
    expect(facade.createMarker.callCount).to.equal(3);
    expect(facade.fitBounds.calledTwice).to.equal(true);
    expect(facade.fitBounds.secondCall.args[0]).to.deep.equal([
      { lat: 45, lng: 10 }
    ]);
    unmount();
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
