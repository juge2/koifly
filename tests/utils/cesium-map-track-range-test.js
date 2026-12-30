import { expect } from 'chai';
import Sinon from 'sinon';
import { CesiumMap } from '../../src/utils/cesium-facade';


function createRangeMap() {
  const fromPoints = Sinon.stub();
  class BoundingSphere {
    constructor(center, radius) {
      this.center = center;
      this.radius = radius;
    }
  }
  BoundingSphere.fromPoints = fromPoints;
  function HeadingPitchRange(heading, pitch, range) {
    this.heading = heading;
    this.pitch = pitch;
    this.range = range;
  }
  const Cesium = {
    BoundingSphere,
    HeadingPitchRange,
    Math: { toRadians: value => value }
  };
  const flyToBoundingSphere = Sinon.spy();
  const map = new CesiumMap(Cesium);
  map.viewer = {
    isDestroyed: () => false,
    camera: {
      flyToBoundingSphere,
      heading: 0,
      pitch: -Math.PI / 4
    },
    clock: { shouldAnimate: false }
  };
  map.positions = [{ id: 0 }, { id: 1 }, { id: 2 }, { id: 3 }];
  map.trackBoundingSphere = new BoundingSphere({ id: 'track' }, 50);
  map.followEnabled = false;
  map.fpvEnabled = false;
  return { map, fromPoints, flyToBoundingSphere };
}


describe('CesiumMap track range', () => {
  it('fits the selected track sector and remembers the range', () => {
    const { map, fromPoints, flyToBoundingSphere } = createRangeMap();
    fromPoints.returns({ center: { id: 'range' }, radius: 12 });

    map.fitTrackRange(1, 2);

    expect(fromPoints.calledOnce).to.equal(true);
    expect(fromPoints.firstCall.args[0]).to.deep.equal([{ id: 1 }, { id: 2 }]);
    expect(flyToBoundingSphere.calledOnce).to.equal(true);
    expect(flyToBoundingSphere.firstCall.args[0].center).to.deep.equal({ id: 'range' });
    expect(map.trackRange).to.deep.equal({ startIndex: 1, endIndex: 2 });
  });

  it('clears the range and fits the whole track again', () => {
    const { map, fromPoints, flyToBoundingSphere } = createRangeMap();
    fromPoints.returns({ center: { id: 'range' }, radius: 12 });
    map.fitTrackRange(1, 2);
    fromPoints.resetHistory();
    flyToBoundingSphere.resetHistory();

    map.fitTrackRange();

    expect(map.trackRange).to.equal(null);
    expect(fromPoints.called).to.equal(false);
    expect(flyToBoundingSphere.calledOnce).to.equal(true);
    expect(flyToBoundingSphere.firstCall.args[0]).to.equal(map.trackBoundingSphere);
  });

  it('clamps and orders the stored range', () => {
    const { map } = createRangeMap();

    map.fitTrackRange(2, 10);
    expect(map.trackRange).to.deep.equal({ startIndex: 2, endIndex: 3 });

    map.fitTrackRange(2, 0);
    expect(map.trackRange).to.deep.equal({ startIndex: 0, endIndex: 2 });
  });

  it('keeps the range without moving the camera while replaying or following', () => {
    const { map, flyToBoundingSphere } = createRangeMap();
    map.viewer.clock.shouldAnimate = true;

    map.fitTrackRange(1, 2);
    expect(map.trackRange).to.deep.equal({ startIndex: 1, endIndex: 2 });
    expect(flyToBoundingSphere.called).to.equal(false);

    map.viewer.clock.shouldAnimate = false;
    map.followEnabled = true;
    map.fitTrackRange(0, 1);
    expect(flyToBoundingSphere.called).to.equal(false);

    map.followEnabled = false;
    map.fitTrack();
    expect(flyToBoundingSphere.calledOnce).to.equal(true);
  });

  it('keeps the current 3D camera heading and pitch when moving to a new sector', () => {
    const { map, fromPoints, flyToBoundingSphere } = createRangeMap();
    fromPoints.returns({ center: { id: 'range' }, radius: 12 });
    map.viewer.camera.heading = 1.2;
    map.viewer.camera.pitch = -0.6;

    map.fitTrackRange(1, 2);

    const offset = flyToBoundingSphere.firstCall.args[1].offset;
    expect(offset.heading).to.be.closeTo(1.2, 0.0001);
    expect(offset.pitch).to.be.closeTo(-0.6, 0.0001);
  });

  it('clamps the preserved pitch to a usable view angle', () => {
    const { map, fromPoints, flyToBoundingSphere } = createRangeMap();
    fromPoints.returns({ center: { id: 'range' }, radius: 12 });
    map.viewer.camera.pitch = 0.4;

    map.fitTrackRange(1, 2);

    const offset = flyToBoundingSphere.firstCall.args[1].offset;
    expect(offset.pitch).to.be.closeTo(-Math.PI * 0.08, 0.0001);
  });

  it('uses the default direction when loading a new track', () => {
    const { map, fromPoints, flyToBoundingSphere } = createRangeMap();
    fromPoints.returns({ center: { id: 'range' }, radius: 12 });
    map.viewer.camera.heading = 1.2;
    map.viewer.camera.pitch = -0.6;

    map.fitTrack({ preserveDirection: false });

    const offset = flyToBoundingSphere.firstCall.args[1].offset;
    expect(offset.heading).to.equal(0);
    expect(offset.pitch).to.be.closeTo(-Math.PI / 4, 0.0001);
  });

  it('resets recenter view to the full track with the initial camera direction', () => {
    const { map, flyToBoundingSphere } = createRangeMap();
    const onResetView = Sinon.spy();
    map.onResetView = onResetView;
    map.viewer.camera.heading = 1.2;
    map.viewer.camera.pitch = -0.6;
    map.trackRange = { startIndex: 1, endIndex: 2 };

    map.recenterView();

    expect(map.trackRange).to.equal(null);
    expect(flyToBoundingSphere.calledOnce).to.equal(true);
    expect(flyToBoundingSphere.firstCall.args[0]).to.equal(map.trackBoundingSphere);
    const offset = flyToBoundingSphere.firstCall.args[1].offset;
    expect(offset.heading).to.equal(0);
    expect(offset.pitch).to.be.closeTo(-Math.PI / 4, 0.0001);
    expect(onResetView.calledOnce).to.equal(true);
  });

  it('does not move the camera when already showing the full track', () => {
    const { map, flyToBoundingSphere } = createRangeMap();

    map.fitTrackRange();

    expect(flyToBoundingSphere.called).to.equal(false);
  });

  it('uses a minimum bounding radius for a single point', () => {
    const { map, fromPoints, flyToBoundingSphere } = createRangeMap();
    fromPoints.returns({ center: { id: 'point' }, radius: 0 });

    map.fitTrackRange(2, 2);

    const sphere = flyToBoundingSphere.firstCall.args[0];
    expect(sphere.center).to.deep.equal({ id: 'point' });
    expect(sphere.radius).to.equal(1);
  });
});
