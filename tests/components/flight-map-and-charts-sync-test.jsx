import { expect } from 'chai';
import Sinon from 'sinon';
import CesiumFlightMap from '../../src/components/common/maps/cesium-flight-map';
import FlightMapAndCharts from '../../src/components/flight-views/flight-map-and-charts';


describe('flight map and charts sync', () => {
  afterEach(() => {
    Sinon.restore();
  });

  it('debounces chart zoom range updates to the map', () => {
    const clock = Sinon.useFakeTimers();
    const view = new FlightMapAndCharts();
    view.props = {};
    view.setState = updater => {
      const next = typeof updater === 'function' ? updater(view.state) : updater;
      if (next) {
        view.state = { ...view.state, ...next };
      }
    };

    view.handleChartZoomRange({ startIndex: 1, endIndex: 3 });
    expect(view.state.trackRange).to.equal(null);
    clock.tick(100);
    expect(view.state.trackRange).to.equal(null);

    view.handleChartZoomRange({ startIndex: 2, endIndex: 4 });
    clock.tick(100);
    expect(view.state.trackRange).to.equal(null);
    clock.tick(50);
    expect(view.state.trackRange).to.deep.equal({ startIndex: 2, endIndex: 4 });
  });

  it('resets charts, overview slider and pending range when the 3D map resets its view', () => {
    const clock = Sinon.useFakeTimers();
    const view = new FlightMapAndCharts();
    view.props = {};
    view.setState = updater => {
      const next = typeof updater === 'function' ? updater(view.state) : updater;
      if (next) {
        view.state = { ...view.state, ...next };
      }
    };
    const resetZoom = Sinon.spy();
    view.chartsRef = { resetZoom };
    view.handleChartZoomRange({ startIndex: 1, endIndex: 3 });

    view.handleMapResetView();
    clock.tick(200);

    expect(resetZoom.calledOnce).to.equal(true);
    expect(view.state.trackRange).to.equal(null);
  });

  it('keeps the charts ref callback bound', () => {
    const view = new FlightMapAndCharts();
    const charts = {};

    const ref = view.setChartsRef;
    ref(charts);

    expect(view.chartsRef).to.equal(charts);
  });

  it('forwards the 3D map reset view callback', () => {
    const onResetView = Sinon.spy();
    const map = new CesiumFlightMap();
    map.props = { onResetView };

    map.handleMapResetView();

    expect(onResetView.calledOnce).to.equal(true);
  });
});
