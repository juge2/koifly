/* eslint-disable */
import { expect } from 'chai';
import Altitude from '../../src/utils/altitude';
import chartService from '../../src/services/chart-service';

describe('chartService.getTerrainSeries', () => {
  it('returns null when the profile is missing', () => {
    expect(chartService.getTerrainSeries(null, 'meters')).to.equal(null);
    expect(chartService.getTerrainSeries({ samples: [] }, 'meters')).to.equal(null);
  });

  it('maps terrain samples to chart points in the pilot unit', () => {
    const series = chartService.getTerrainSeries({
      samples: [
        { t: 0, e: 1000 },
        { t: 60, e: 1100.4 }
      ]
    }, 'meters');

    expect(series.data).to.deep.equal([
      { x: 0, y: 1000 },
      { x: 60, y: 1100 }
    ]);
    expect(series.name).to.equal('Terrain');
    expect(series.type).to.equal('area');
    expect(series.enableMouseTracking).to.equal(false);
  });

  it('converts terrain elevations to feet', () => {
    const series = chartService.getTerrainSeries({
      samples: [
        { t: 0, e: 100 },
        { t: 60, e: 200 }
      ]
    }, 'feet');

    expect(series.data[0].y).to.equal(328);
    expect(series.data[1].y).to.equal(656);
  });
});
