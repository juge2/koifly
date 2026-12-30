import React from 'react';
import { expect } from 'chai';
import Sinon from 'sinon';
import CesiumFlightMap from '../../src/components/common/maps/cesium-flight-map';


describe('CesiumFlightMap view controls', () => {
  afterEach(() => {
    Sinon.restore();
  });

  it('repeats a view action while the pointer stays pressed', () => {
    const clock = Sinon.useFakeTimers();
    const view = new CesiumFlightMap();
    const action = Sinon.spy();

    view.startViewRepeat(action);
    expect(action.callCount).to.equal(1);

    clock.tick(299);
    expect(action.callCount).to.equal(1);

    clock.tick(1);
    clock.tick(80);
    expect(action.callCount).to.equal(2);

    clock.tick(160);
    expect(action.callCount).to.equal(4);

    view.stopViewRepeat();
    clock.tick(500);
    expect(action.callCount).to.equal(4);
  });

  it('ignores non-primary pointer buttons', () => {
    const view = new CesiumFlightMap();
    const action = Sinon.spy();

    view.handleViewRepeatStart({ button: 2, preventDefault: Sinon.spy() }, action);

    expect(action.called).to.equal(false);
    view.stopViewRepeat();
  });

  it('shows the Labels checkbox before Follow', () => {
    const view = new CesiumFlightMap();
    view.props = { isPopoutEnabled: false };
    const controls = view.renderControls();
    const labels = React.Children.toArray(controls.props.children)
      .filter(child => child && child.type === 'label');
    const titles = labels.map(label => label.props.title);

    expect(titles[0]).to.contain('labels on the map');
    expect(titles[1]).to.contain('Follow the glider');
  });

  it('fits the 3D map to the chart track range and back to the full track', () => {
    const view = new CesiumFlightMap();
    view.map = { fitTrackRange: Sinon.spy() };

    view.props = { trackRange: { startIndex: 1, endIndex: 3 } };
    view.applyTrackRange();
    expect(view.map.fitTrackRange.calledOnceWithExactly(1, 3)).to.equal(true);

    view.props = { trackRange: null };
    view.applyTrackRange();
    expect(view.map.fitTrackRange.callCount).to.equal(2);
    expect(view.map.fitTrackRange.secondCall.args).to.deep.equal([]);
  });
});
