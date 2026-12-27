import { expect } from 'chai';
import Sinon from 'sinon';
import CesiumFlightMap from '../../src/components/common/maps/cesium-flight-map';
import uiStateService from '../../src/services/ui-state-service';


describe('CesiumFlightMap labels toggle', () => {
  afterEach(() => {
    Sinon.restore();
  });

  it('updates the map, state and stored preference when labels are toggled', () => {
    const view = new CesiumFlightMap();
    view.state = Object.assign({}, view.state, { showLabels: true });
    view.setState = changes => {
      view.state = Object.assign({}, view.state, changes);
    };
    view.map = { setMapLabels: Sinon.spy() };
    const setSetting = Sinon.stub(uiStateService, 'setSetting');

    view.handleLabelsChange({ target: { checked: false } });

    expect(view.map.setMapLabels.calledOnceWithExactly(false)).to.equal(true);
    expect(view.state.showLabels).to.equal(false);
    expect(setSetting.calledOnceWithExactly('cesiumMapLabels', false)).to.equal(true);
  });
});
