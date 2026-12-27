import { expect } from 'chai';
import Sinon from 'sinon';
import { CesiumMap } from '../../src/utils/cesium-facade';


function createMap({ isDrawing = false, showFullTrack = false, elapsedSeconds = 0 } = {}) {
  const map = new CesiumMap({
    BoundingSphere: {
      fromPoints: Sinon.stub().returns({ radius: 10 })
    }
  });
  map.viewer = {
    isDestroyed: () => false
  };
  map.positions = [{ id: 0 }, { id: 1 }, { id: 2 }];
  map.times = [0, 60, 120];
  map.trackData = {
    points: [
      { lat: 45, lng: 10, altitude: 1000, airtimeInSeconds: 0 },
      { lat: 45.01, lng: 10, altitude: 1100, airtimeInSeconds: 60 },
      { lat: 45.02, lng: 10, altitude: 1200, airtimeInSeconds: 120 }
    ],
    profileTerrain: null
  };
  map.trackRuns = [];
  map.isDrawing = isDrawing;
  map.showFullTrack = showFullTrack;
  map.getElapsedSeconds = () => elapsedSeconds;
  map.createTrackPositions = Sinon.stub().returns(map.positions);
  map.getMeshElevations = Sinon.stub().returns([]);
  map.rebuildPositionProperty = Sinon.stub();
  map.computeCourse = Sinon.stub();
  map.updateArrow = Sinon.stub();
  map.renderNoteEntities = Sinon.stub();
  map.applyTrackProgress = Sinon.stub();
  return map;
}


describe('CesiumMap track progress', () => {
  it('keeps the whole track visible when positions refresh before replay starts', () => {
    const map = createMap({ isDrawing: false, elapsedSeconds: 0 });

    map.refreshTrackPositions();

    expect(map.applyTrackProgress.calledOnceWithExactly(2)).to.equal(true);
    expect(map.updateArrow.calledOnceWithExactly(0)).to.equal(true);
  });

  it('keeps the revealed progress when positions refresh during replay', () => {
    const map = createMap({ isDrawing: true, elapsedSeconds: 60 });

    map.refreshTrackPositions();

    expect(map.applyTrackProgress.calledOnceWithExactly(1)).to.equal(true);
    expect(map.updateArrow.calledOnceWithExactly(1)).to.equal(true);
  });

  it('shows the full track with the arrow at the current point when enabled', () => {
    const map = createMap({ isDrawing: true, showFullTrack: true, elapsedSeconds: 60 });

    map.refreshTrackPositions();

    expect(map.applyTrackProgress.calledOnceWithExactly(2)).to.equal(true);
    expect(map.updateArrow.calledOnceWithExactly(1)).to.equal(true);
  });

  it('keeps the overview track when full-track is unchecked before replay starts', () => {
    const map = createMap({ isDrawing: false, showFullTrack: true });

    map.setFullTrack(false);

    expect(map.showFullTrack).to.equal(false);
    expect(map.applyTrackProgress.calledOnceWithExactly(2)).to.equal(true);
  });
});
