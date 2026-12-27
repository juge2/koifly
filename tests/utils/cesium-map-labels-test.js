import { expect } from 'chai';
import Sinon from 'sinon';
import { CesiumMap } from '../../src/utils/cesium-facade';


function createMapWithLayers({ ionToken = null, showLabels = true } = {}) {
  const added = [];
  const fakeCesium = {
    UrlTemplateImageryProvider: class {
      constructor(options) {
        this.options = options;
      }
    },
    Credit: class {
      constructor(text) {
        this.text = text;
      }
    },
    IonImageryProvider: {
      fromAssetId: Sinon.stub().callsFake(assetId => Promise.resolve({ assetId }))
    }
  };
  const map = new CesiumMap(fakeCesium);
  map.ionToken = ionToken;
  map.showMapLabels = showLabels;
  map.mapStyle = 'topo';
  map.viewer = {
    isDestroyed: () => false,
    imageryLayers: {
      addImageryProvider: provider => {
        const layer = { provider };
        added.push(layer);
        return layer;
      },
      remove: Sinon.spy()
    }
  };
  return { map, added, fakeCesium };
}

function flushPromises() {
  return new Promise(resolve => setTimeout(resolve, 0));
}


describe('CesiumMap map labels', () => {
  afterEach(() => {
    Sinon.restore();
  });

  it('uses unlabeled hillshade and removes the old imagery when labels are disabled', () => {
    const { map } = createMapWithLayers({ showLabels: true });

    map.setMapStyle('topo');
    expect(map.baseImageryLayer.provider.options.url).to.contain('World_Topo_Map');

    map.setMapLabels(false);

    expect(map.baseImageryLayer.provider.options.url).to.contain('World_Hillshade');
    expect(map.viewer.imageryLayers.remove.called).to.equal(true);
  });

  it('switches Cesium ion satellite imagery between labeled and unlabeled assets', async () => {
    const labeled = createMapWithLayers({ ionToken: 'token', showLabels: true });
    labeled.map.setMapStyle('satellite');
    await flushPromises();
    expect(labeled.fakeCesium.IonImageryProvider.fromAssetId.calledOnceWithExactly(3)).to.equal(true);

    const unlabeled = createMapWithLayers({ ionToken: 'token', showLabels: false });
    unlabeled.map.setMapStyle('satellite');
    await flushPromises();
    expect(unlabeled.fakeCesium.IonImageryProvider.fromAssetId.calledOnceWithExactly(2)).to.equal(true);
  });

  it('adds a reference label overlay to Esri satellite imagery only when labels are enabled', () => {
    const labeled = createMapWithLayers({ showLabels: true });
    labeled.map.setMapStyle('satellite');
    expect(labeled.map.baseImageryLayer.provider.options.url).to.contain('World_Imagery');
    expect(labeled.map.labelImageryLayer.provider.options.url)
      .to.contain('World_Reference_Overlay');

    const unlabeled = createMapWithLayers({ showLabels: false });
    unlabeled.map.setMapStyle('satellite');
    expect(unlabeled.map.labelImageryLayer).to.equal(null);
  });
});
