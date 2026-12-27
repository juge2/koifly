import { expect } from 'chai';
import Sinon from 'sinon';
import { CesiumMap } from '../../src/utils/cesium-facade';


describe('CesiumMap media markers', () => {
  it('clamps media billboards to the rendered terrain', () => {
    const clamp = 'CLAMP_TO_GROUND';
    const fakeCesium = {
      HeightReference: { CLAMP_TO_GROUND: clamp },
      Cartesian3: {
        fromDegrees: Sinon.stub().callsFake((lng, lat, height) => ({ lng, lat, height }))
      }
    };
    const map = new CesiumMap(fakeCesium);
    const added = [];
    map.viewer = {
      isDestroyed: () => false,
      entities: {
        add: entity => {
          added.push(entity);
          return entity;
        },
        remove: Sinon.spy()
      }
    };

    map.setMedia([
      { id: 7, lat: 45.1, lng: 6.2, type: 'photo', title: 'Photo' }
    ], true);

    expect(added).to.have.length(1);
    expect(fakeCesium.Cartesian3.fromDegrees.calledOnce).to.equal(true);
    expect(fakeCesium.Cartesian3.fromDegrees.firstCall.args).to.deep.equal([6.2, 45.1]);
    expect(added[0].billboard.heightReference).to.equal(clamp);
  });
});
