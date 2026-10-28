/* eslint-disable */
import { expect } from 'chai';
import igcService from '../../src/services/igc-service';

describe('igcService.getFlightMetrics', () => {
  const metersPerDegree = 6371000 * Math.PI / 180;

  it('computes ground distance, average ground speed and altitude gain', () => {
    const horizontal = metersPerDegree * 0.001;
    const flightPoints = [
      { lat: 0, lng: 0, altitude: 100, airtimeInSeconds: 0 },
      { lat: 0.001, lng: 0, altitude: 200, airtimeInSeconds: 60 },
      { lat: 0.002, lng: 0, altitude: 250, airtimeInSeconds: 120 }
    ];

    const { groundDistance, averageGroundSpeed, altitudeGain } = igcService.getFlightMetrics(
      flightPoints,
      { launchType: 'foot' }
    );

    expect(groundDistance).to.be.closeTo(2 * horizontal, 0.001);
    expect(averageGroundSpeed).to.be.closeTo((2 * horizontal) / 120, 0.001);
    expect(altitudeGain).to.equal(150);
  });

  it('returns zero metrics for a single point', () => {
    const { groundDistance, averageGroundSpeed, altitudeGain } = igcService.getFlightMetrics([
      { lat: 0, lng: 0, altitude: 100, airtimeInSeconds: 0 }
    ]);

    expect(groundDistance).to.equal(0);
    expect(averageGroundSpeed).to.equal(null);
    expect(altitudeGain).to.equal(0);
  });

  it('returns no speed when airtime is zero', () => {
    const flightPoints = [
      { lat: 0, lng: 0, altitude: 0, airtimeInSeconds: 0 },
      { lat: 0.001, lng: 0, altitude: 0, airtimeInSeconds: 0 }
    ];

    const { groundDistance, averageGroundSpeed } = igcService.getFlightMetrics(flightPoints);

    expect(groundDistance).to.be.greaterThan(0);
    expect(averageGroundSpeed).to.equal(null);
  });

  it('ignores small altitude variations', () => {
    const flightPoints = [
      { lat: 0, lng: 0, altitude: 100, airtimeInSeconds: 0 },
      { lat: 0, lng: 0, altitude: 101, airtimeInSeconds: 1 },
      { lat: 0, lng: 0, altitude: 100, airtimeInSeconds: 2 },
      { lat: 0, lng: 0, altitude: 101, airtimeInSeconds: 3 },
      { lat: 0, lng: 0, altitude: 100, airtimeInSeconds: 4 }
    ];

    expect(igcService.getAltitudeGain(flightPoints)).to.equal(0);
  });

  describe('winch tow climb exclusion', () => {
    const flightPoints = [
      { lat: 0, lng: 0, altitude: 100, airtimeInSeconds: 0 },
      { lat: 0.001, lng: 0, altitude: 120, airtimeInSeconds: 10 },
      { lat: 0.002, lng: 0, altitude: 200, airtimeInSeconds: 20 },
      { lat: 0.003, lng: 0, altitude: 300, airtimeInSeconds: 30 },
      { lat: 0.004, lng: 0, altitude: 350, airtimeInSeconds: 40 },
      { lat: 0.005, lng: 0, altitude: 340, airtimeInSeconds: 50 },
      { lat: 0.006, lng: 0, altitude: 330, airtimeInSeconds: 60 },
      { lat: 0.007, lng: 0, altitude: 330, airtimeInSeconds: 70 },
      { lat: 0.008, lng: 0, altitude: 350, airtimeInSeconds: 80 },
      { lat: 0.009, lng: 0, altitude: 380, airtimeInSeconds: 90 },
      { lat: 0.010, lng: 0, altitude: 370, airtimeInSeconds: 100 }
    ];

    it('excludes the initial tow climb for winch launches by default', () => {
      const { altitudeGain } = igcService.getFlightMetrics(flightPoints, { launchType: 'winch' });

      expect(altitudeGain).to.equal(50);
    });

    it('includes the initial tow climb when the pilot disabled exclusion', () => {
      const { altitudeGain } = igcService.getFlightMetrics(flightPoints, {
        launchType: 'winch',
        excludeTowClimb: false
      });

      expect(altitudeGain).to.equal(300);
    });

    it('includes the initial climb for foot launches', () => {
      const { altitudeGain } = igcService.getFlightMetrics(flightPoints, { launchType: 'foot' });

      expect(altitudeGain).to.equal(300);
    });

    it('reports the altitude gained during the winch tow', () => {
      const { towClimb } = igcService.getFlightMetrics(flightPoints, { launchType: 'winch' });

      expect(towClimb).to.equal(250);
    });

    it('reports the tow climb regardless of the exclusion setting', () => {
      const { towClimb } = igcService.getFlightMetrics(flightPoints, {
        launchType: 'winch',
        excludeTowClimb: false
      });

      expect(towClimb).to.equal(250);
    });

    it('reports no tow climb for foot launches', () => {
      const { towClimb } = igcService.getFlightMetrics(flightPoints, { launchType: 'foot' });

      expect(towClimb).to.equal(null);
    });

    it('reports no tow climb when there is no clear initial tow climb', () => {
      const noTowFlightPoints = [
        { lat: 0, lng: 0, altitude: 100, airtimeInSeconds: 0 },
        { lat: 0.001, lng: 0, altitude: 105, airtimeInSeconds: 10 },
        { lat: 0.002, lng: 0, altitude: 103, airtimeInSeconds: 20 }
      ];
      const { towClimb } = igcService.getFlightMetrics(noTowFlightPoints, { launchType: 'winch' });

      expect(towClimb).to.equal(null);
    });

    it('detects a tow release after a plateau', () => {
      const plateauFlightPoints = [
        { lat: 0, lng: 0, altitude: 100, airtimeInSeconds: 0 },
        { lat: 0.001, lng: 0, altitude: 200, airtimeInSeconds: 30 },
        { lat: 0.002, lng: 0, altitude: 300, airtimeInSeconds: 60 },
        { lat: 0.003, lng: 0, altitude: 300, airtimeInSeconds: 70 },
        { lat: 0.004, lng: 0, altitude: 300, airtimeInSeconds: 85 },
        { lat: 0.005, lng: 0, altitude: 350, airtimeInSeconds: 100 }
      ];

      const { altitudeGain } = igcService.getFlightMetrics(plateauFlightPoints, { launchType: 'winch' });

      expect(altitudeGain).to.equal(50);
    });
  });
});

describe('igcService B record editing', () => {
  const bRecord = 'B1311515159856N01258984EA000890011381';
  const gpsAltIndexes = { start: 30, end: 35 };

  it('decodes a B record', () => {
    const decoded = igcService.decodeBRecord(bRecord, gpsAltIndexes);

    expect(decoded.timeInSeconds).to.equal(13 * 3600 + 11 * 60 + 51);
    expect(decoded.lat).to.be.closeTo(51 + 59.856 / 60, 0.000000001);
    expect(decoded.lng).to.be.closeTo(12 + 58.984 / 60, 0.000000001);
    expect(decoded.validity).to.equal('A');
    expect(decoded.pressureAltitude).to.equal(89);
    expect(decoded.gpsAltitude).to.equal(113);
    expect(decoded.altitude).to.equal(89);
  });

  it('encodes an edited altitude and preserves the rest of the record', () => {
    const encoded = igcService.encodeBRecord(bRecord, { pressureAltitude: 1234 }, gpsAltIndexes);

    expect(encoded).to.equal('B1311515159856N01258984EA012340011381');
    expect(encoded.substr(35)).to.equal('81');
  });

  it('encodes an edited GPS altitude without changing pressure altitude', () => {
    const encoded = igcService.encodeBRecord(bRecord, { gpsAltitude: 456 }, gpsAltIndexes);
    const decoded = igcService.decodeBRecord(encoded, gpsAltIndexes);

    expect(decoded.gpsAltitude).to.equal(456);
    expect(decoded.pressureAltitude).to.equal(89);
  });

  it('encodes edited time and coordinates', () => {
    const encoded = igcService.encodeBRecord(bRecord, {
      timeInSeconds: 5 * 3600 + 6 * 60 + 7,
      lat: -(45 + 30.5 / 60),
      lng: -(120 + 15.25 / 60)
    }, gpsAltIndexes);

    const decoded = igcService.decodeBRecord(encoded, gpsAltIndexes);

    expect(decoded.timeInSeconds).to.equal(5 * 3600 + 6 * 60 + 7);
    expect(decoded.lat).to.be.closeTo(-(45 + 30.5 / 60), 0.00000001);
    expect(decoded.lng).to.be.closeTo(-(120 + 15.25 / 60), 0.00000001);
  });

  it('returns B records with line indexes and preserves CRLF suffixes', () => {
    const igc = [
      'AXXXRANDOM',
      'HFDTE010124',
      'B1311515159856N01258984EA000890011381',
      'B1311525159857N01258985EA0009000114',
      'LXXX'
    ].join('\r\n');

    const { records, gpsAltIndexes: indexes } = igcService.getBRecordsDetails(igc);

    expect(records).to.have.length(2);
    expect(records[0].lineIndex).to.equal(2);
    expect(records[0].lineSuffix).to.equal('\r');
    expect(records[0].raw).to.equal(bRecord);
    expect(records[1].index).to.equal(1);
    expect(indexes).to.deep.equal(gpsAltIndexes);
  });

  it('rejects an altitude outside the B record field range', () => {
    expect(() => igcService.encodeBRecord(bRecord, { pressureAltitude: 100000 }, gpsAltIndexes))
      .to.throw('Altitude should be between');
  });
});

describe('igcService altitude source', () => {
  const igc = [
    'AXXXRANDOM',
    'HFDTE031026',
    'B1422235159790N01257949EA000030020380',
    'B1422245159786N01257948EA000020020083',
    'B1422255159782N01257948EA000000019776',
    'B1422265159778N01257949EA-00020019376',
    'B1422275159774N01257951EA-00030019098'
  ].join('\n');

  it('treats pressure altitude 0 as a real altitude', () => {
    const { flightPoints } = igcService.getIgcTrackDetails(igc, 'meters');

    expect(flightPoints.map(point => point.altitude)).to.deep.equal([3, 2, 0, -2, -3]);
  });

  it('uses the same altitude source for decoded B records', () => {
    const { records } = igcService.getBRecordsDetails(igc);

    expect(records.map(record => record.altitude)).to.deep.equal([3, 2, 0, -2, -3]);
    expect(records[2].gpsAltitude).to.equal(197);
  });

  it('uses GPS altitude for the whole flight when pressure data is missing', () => {
    const noPressureIgc = [
      'AXXXRANDOM',
      'HFDTE031026',
      'B1422245159786N01257948EA000000020083',
      'B1422255159782N01257948EA000000019776'
    ].join('\n');

    const { flightPoints } = igcService.getIgcTrackDetails(noPressureIgc, 'meters');

    expect(flightPoints.map(point => point.altitude)).to.deep.equal([200, 197]);
  });
});
