import { expect } from 'chai';
import getFlightMetrics from '../../src/server/helpers/get-flight-metrics';


describe('server getFlightMetrics', () => {
  it('returns altitude bounds in meters from the IGC', () => {
    const igc = [
      'AXXXRANDOM',
      'HFDTE031026',
      'B1422245159786N01257948EA000000020083',
      'B1422255159782N01257948EA000000019776'
    ].join('\n');

    const metrics = getFlightMetrics(igc, { launchType: 'foot', excludeTowClimb: true });

    expect(metrics.altitude).to.equal(200);
    expect(metrics.maxAltitude).to.equal(200);
    expect(metrics.minAltitude).to.equal(197);
    expect(metrics.groundDistance).to.be.a('number');
  });
});
