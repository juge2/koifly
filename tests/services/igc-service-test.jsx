/* eslint-disable */
import { expect } from 'chai';
import igcService from '../../src/services/igc-service';

const makeSquareTrack = ({
  circles = 1,
  direction = 'right',
  altitudeStep = 20,
  secondsPerLeg = 10,
  sizeMeters = 100,
  baseLat = 45,
  baseLng = 10,
  startAltitude = 100,
  startTime = 0
} = {}) => {
  const latStep = sizeMeters / 111320;
  const lngStep = sizeMeters / (111320 * Math.cos(baseLat * Math.PI / 180));
  const turnDirections = direction === 'right'
    ? [ 'east', 'south', 'west', 'north' ]
    : [ 'west', 'south', 'east', 'north' ];
  const legs = [ 'north' ];

  for (let i = 0; i < circles; i++) {
    legs.push(...turnDirections);
  }

  const altitudePerLeg = altitudeStep / 4;
  const points = [ {
    lat: baseLat,
    lng: baseLng,
    altitude: startAltitude,
    airtimeInSeconds: startTime
  } ];
  let lat = baseLat;
  let lng = baseLng;
  let altitude = startAltitude;

  legs.forEach((leg, index) => {
    if (leg === 'north') {
      lat += latStep;
    } else if (leg === 'south') {
      lat -= latStep;
    } else if (leg === 'east') {
      lng += lngStep;
    } else {
      lng -= lngStep;
    }
    altitude += altitudePerLeg;

    points.push({
      lat,
      lng,
      altitude,
      airtimeInSeconds: startTime + (index + 1) * secondsPerLeg
    });
  });

  return points;
};

const makeTurnTrack = (turns, { segmentMeters = 10, secondsPerSegment = 10, altitude = 100 } = {}) => {
  const latStep = segmentMeters / 111320;
  const points = [ { lat: 45, lng: 10, altitude, airtimeInSeconds: 0 } ];
  let lat = 45;
  let lng = 10;
  let bearing = 0;

  lat += latStep;
  points.push({ lat, lng, altitude, airtimeInSeconds: secondsPerSegment });

  turns.forEach((turn, index) => {
    bearing += turn;
    const bearingInRadians = bearing * Math.PI / 180;
    lat += latStep * Math.cos(bearingInRadians);
    lng += (segmentMeters / (111320 * Math.cos(lat * Math.PI / 180))) * Math.sin(bearingInRadians);

    points.push({
      lat,
      lng,
      altitude,
      airtimeInSeconds: (index + 2) * secondsPerSegment
    });
  });

  return points;
};

const makeAltitudePoints = altitudes => altitudes.map((altitude, index) => ({
  altitude,
  airtimeInSeconds: index * 10
}));

const makeThermalCircle = startIndex => ({
  startIndex,
  endIndex: startIndex + 2,
  startTime: startIndex * 10,
  endTime: (startIndex + 2) * 10,
  direction: 'right',
  type: 'thermal'
});

describe('igcService circle analysis', () => {
  it('detects a right circle and classifies it as thermal', () => {
    const circles = igcService.getCircles(makeSquareTrack({ circles: 1 }));

    expect(circles).to.have.length(1);
    expect(circles[0]).to.include({
      startIndex: 1,
      endIndex: 5,
      direction: 'right',
      type: 'thermal'
    });
    expect(circles[0].altitudeChange).to.be.closeTo(20, 0.000001);
  });

  it('detects a left circle', () => {
    const circles = igcService.getCircles(makeSquareTrack({ circles: 1, direction: 'left' }));

    expect(circles).to.have.length(1);
    expect(circles[0].direction).to.equal('left');
  });

  it('resamples track points at least three seconds apart', () => {
    const flightPoints = Array.from({ length: 7 }, (unused, airtimeInSeconds) => ({
      lat: 45,
      lng: 10,
      altitude: 100,
      airtimeInSeconds
    }));

    const trackPoints = igcService.getCircleTrackPoints(flightPoints);

    expect(trackPoints.map(trackPoint => trackPoint.index)).to.deep.equal([0, 3, 6]);
  });

  it('calculates circle diameter after removing wind drift', () => {
    const radius = 25;
    const windSpeed = 2;
    const lngScale = 111320 * Math.cos(45 * Math.PI / 180);
    const flightPoints = [];

    for (let time = 0; time <= 60; time += 5) {
      const angle = (time / 60) * 2 * Math.PI;
      flightPoints.push({
        lat: 45 + (radius * Math.cos(angle)) / 111320,
        lng: 10 + (radius * Math.sin(angle) + windSpeed * time) / lngScale,
        altitude: 100,
        airtimeInSeconds: time
      });
    }

    const diameter = igcService.getCircleDiameter(flightPoints, 0, flightPoints.length - 1);

    expect(diameter).to.be.closeTo(radius * 2, 1);
  });

  it('classifies flat, down, spiral and thermal circles by average climb rate', () => {
    const cases = [
      { altitudeStep: 0, type: 'flat' },
      { altitudeStep: 12, type: 'flat' },
      { altitudeStep: -12, type: 'flat' },
      { altitudeStep: -20, type: 'down' },
      { altitudeStep: -200, type: 'spiral' },
      { altitudeStep: 20, type: 'thermal' }
    ];

    cases.forEach(({ altitudeStep, type }) => {
      const circles = igcService.getCircles(makeSquareTrack({ circles: 1, altitudeStep }));
      expect(circles[0].type).to.equal(type);
    });
  });

  it('uses the exact average climb rate boundaries', () => {
    expect(igcService.getCircleType(0.31)).to.equal('thermal');
    expect(igcService.getCircleType(0.3)).to.equal('flat');
    expect(igcService.getCircleType(-0.3)).to.equal('flat');
    expect(igcService.getCircleType(-0.31)).to.equal('down');
    expect(igcService.getCircleType(-4.99)).to.equal('down');
    expect(igcService.getCircleType(-5)).to.equal('spiral');
  });

  it('detects a full circle when all consecutive turns go the same way', () => {
    const circles = igcService.getCircles(makeTurnTrack([ 90, 90, 90, 90 ]));

    expect(circles).to.have.length(1);
    expect(circles[0].direction).to.equal('right');
    expect(circles[0]).to.include({ startIndex: 1, endIndex: 5 });
  });

  it('stops a circle when the turn direction changes', () => {
    const circles = igcService.getCircles(makeTurnTrack([ 100, 100, 100, 50, -60, 20 ]));

    expect(circles).to.have.length(0);
  });

  it('tolerates a brief turn-direction glitch', () => {
    const circles = igcService.getCircles(makeTurnTrack([ 100, 100, -10, 100, 100 ]));

    expect(circles).to.have.length(1);
    expect(circles[0].direction).to.equal('right');
  });

  it('starts a new circle after a direction change', () => {
    const circles = igcService.getCircles(makeTurnTrack([ 100, 100, -10, -90, -90, -90, -90 ]));

    expect(circles).to.have.length(1);
    expect(circles[0].direction).to.equal('left');
  });

  it('groups consecutive thermal circles into a thermal event', () => {
    const points = makeSquareTrack({ circles: 3 });
    const analysis = igcService.getCircleAnalysis(points);

    expect(analysis.summary.circleCount).to.equal(3);
    expect(analysis.summary.thermalEventCount).to.equal(1);
    expect(analysis.summary.thermalGainMax).to.be.closeTo(60, 0.000001);
    expect(analysis.thermals[0]).to.include({ circleCount: 3, direction: 'right' });
  });

  it('creates a thermal event from two thermal circles gaining at least 50 meters', () => {
    const analysis = igcService.getCircleAnalysis(makeSquareTrack({ circles: 2, altitudeStep: 30 }));

    expect(analysis.summary.thermalCircleCount).to.equal(2);
    expect(analysis.summary.thermalEventCount).to.equal(1);
    expect(analysis.summary.thermalGainMax).to.be.closeTo(60, 0.000001);
    expect(analysis.thermals[0]).to.include({ circleCount: 2, direction: 'right' });
  });

  it('does not create a thermal event when two thermal circles gain less than 50 meters', () => {
    const analysis = igcService.getCircleAnalysis(makeSquareTrack({ circles: 2 }));

    expect(analysis.summary.thermalCircleCount).to.equal(2);
    expect(analysis.summary.thermalEventCount).to.equal(0);
    expect(analysis.summary.thermalGainMax).to.equal(null);
  });

  it('summarizes circle counts and thermal gains', () => {
    const circles = [
      { direction: 'right', type: 'thermal' },
      { direction: 'right', type: 'thermal' },
      { direction: 'left', type: 'thermal' },
      { direction: 'right', type: 'flat' },
      { direction: 'left', type: 'down' },
      { direction: 'right', type: 'spiral' }
    ];
    const summary = igcService.summarizeCircles(circles, [ { gain: 30 }, { gain: 50 } ]);

    expect(summary).to.include({
      circleCount: 6,
      leftCircleCount: 2,
      rightCircleCount: 4,
      flatCircleCount: 1,
      thermalCircleCount: 3,
      downCircleCount: 1,
      spiralCircleCount: 1,
      thermalEventCount: 2
    });
    expect(summary.thermalGainAvg).to.equal(40);
    expect(summary.thermalGainMax).to.equal(50);
  });

  it('summarizes average, minimum and maximum circle diameter', () => {
    const circles = [
      { direction: 'right', type: 'flat', diameter: 40 },
      { direction: 'left', type: 'flat', diameter: 60 },
      { direction: 'right', type: 'flat', diameter: 80 }
    ];
    const summary = igcService.summarizeCircles(circles, []);

    expect(summary).to.include({
      averageCircleDiameter: 60,
      minCircleDiameter: 40,
      maxCircleDiameter: 80
    });
  });

  it('returns empty circle metrics when there are no circles', () => {
    const metrics = igcService.getCircleMetrics([
      { lat: 45, lng: 10, altitude: 100, airtimeInSeconds: 0 },
      { lat: 45.001, lng: 10, altitude: 110, airtimeInSeconds: 10 }
    ]);

    expect(metrics).to.include({
      circleCount: 0,
      leftCircleCount: 0,
      rightCircleCount: 0,
      flatCircleCount: 0,
      thermalCircleCount: 0,
      downCircleCount: 0,
      spiralCircleCount: 0,
      thermalEventCount: 0
    });
    expect(metrics.thermalGainAvg).to.equal(null);
    expect(metrics.thermalGainMax).to.equal(null);
    expect(metrics.averageCircleDiameter).to.equal(null);
    expect(metrics.minCircleDiameter).to.equal(null);
    expect(metrics.maxCircleDiameter).to.equal(null);
  });

  it('ends a thermal event at the next altitude plateau', () => {
    const points = makeAltitudePoints([
      100, 110, 120, 130, 140, 150, 160,
      160, 160, 160, 160, 160, 160, 160, 160
    ]);
    const circles = [ makeThermalCircle(0), makeThermalCircle(2), makeThermalCircle(4) ];

    const thermals = igcService.getThermalEvents(circles, points);

    expect(thermals).to.have.length(1);
    expect(thermals[0]).to.include({ startIndex: 0, endIndex: 6, circleCount: 3 });
    expect(thermals[0].gain).to.equal(60);
  });

  it('starts a new thermal event after a plateau', () => {
    const points = makeAltitudePoints([
      100, 110, 120, 130, 140, 150, 160,
      160, 160, 160,
      100, 100, 100,
      100, 110, 120, 130, 140, 150, 160,
      160, 160, 160
    ]);
    const circles = [
      makeThermalCircle(0), makeThermalCircle(2), makeThermalCircle(4),
      makeThermalCircle(13), makeThermalCircle(15), makeThermalCircle(17)
    ];

    const thermals = igcService.getThermalEvents(circles, points);

    expect(thermals).to.have.length(2);
    expect(thermals[0]).to.include({ startIndex: 0, endIndex: 6 });
    expect(thermals[1]).to.include({ startIndex: 13, endIndex: 19 });
    expect(thermals[1].gain).to.equal(60);
  });

  it('splits thermal events separated by a long glide', () => {
    const points = makeAltitudePoints([
      100, 110, 120, 130, 140, 150, 160,
      160, 160, 160,
      100, 100, 100, 100, 100, 100, 100, 100, 100, 100,
      100, 100, 100, 100, 100, 100, 100, 100, 100, 100,
      100, 110, 120, 130, 140, 150, 160,
      160, 160, 160
    ]);
    const circles = [
      makeThermalCircle(0), makeThermalCircle(2), makeThermalCircle(4),
      makeThermalCircle(30), makeThermalCircle(32), makeThermalCircle(34)
    ];

    const thermals = igcService.getThermalEvents(circles, points);

    expect(thermals).to.have.length(2);
    expect(thermals[0]).to.include({ startIndex: 0, endIndex: 6 });
    expect(thermals[1]).to.include({ startIndex: 30, endIndex: 36 });
  });

  it('groups thermal circles up to 60 seconds apart and splits longer gaps', () => {
    const points = makeAltitudePoints([
      100, 100, 100, 100, 100, 100, 100, 100, 140, 150, 150
    ]);
    const grouped = igcService.getThermalEvents(
      [ makeThermalCircle(0), makeThermalCircle(8) ],
      points
    );
    const split = igcService.getThermalEvents(
      [ makeThermalCircle(0), makeThermalCircle(9) ],
      points
    );

    expect(grouped).to.have.length(1);
    expect(grouped[0]).to.include({ startIndex: 0, endIndex: 9, circleCount: 2 });
    expect(split).to.have.length(0);
  });

  it('keeps a thermal event together across a short sink', () => {
    const points = makeAltitudePoints([
      100, 110, 120, 130, 140, 150, 160,
      155, 140, 137, 140, 145, 155,
      170, 180, 190,
      190, 190, 190, 190, 190, 190, 190
    ]);
    const circles = [ makeThermalCircle(0), makeThermalCircle(2) ];

    const thermals = igcService.getThermalEvents(circles, points);

    expect(thermals).to.have.length(1);
    expect(thermals[0]).to.include({ startIndex: 0, endIndex: 15, circleCount: 2 });
    expect(thermals[0].gain).to.equal(90);
  });

  it('ends a thermal event when a sink is deeper than allowed', () => {
    const points = makeAltitudePoints([
      100, 110, 120, 130, 140, 150, 160,
      150, 110,
      160, 170, 180, 180, 180, 180, 180, 180, 180
    ]);
    const circles = [ makeThermalCircle(0), makeThermalCircle(2) ];

    const thermals = igcService.getThermalEvents(circles, points);

    expect(thermals).to.have.length(1);
    expect(thermals[0]).to.include({ startIndex: 0, endIndex: 6 });
    expect(thermals[0].gain).to.equal(60);
  });

  it('ends a thermal event when a short sink lasts too long', () => {
    const points = makeAltitudePoints([
      100, 110, 120, 130, 140, 150, 160,
      140, 136, 136, 136, 136, 136, 150,
      160, 170, 170, 170, 170, 170, 170, 170
    ]);
    const circles = [ makeThermalCircle(0), makeThermalCircle(2) ];

    const thermals = igcService.getThermalEvents(circles, points);

    expect(thermals).to.have.length(1);
    expect(thermals[0]).to.include({ startIndex: 0, endIndex: 6 });
    expect(thermals[0].gain).to.equal(60);
  });
});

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

    it('reports the time spent towing', () => {
      const { towTime } = igcService.getFlightMetrics(flightPoints, { launchType: 'winch' });

      expect(towTime).to.equal(40);
    });

    it('reports no tow time for foot launches', () => {
      const { towTime } = igcService.getFlightMetrics(flightPoints, { launchType: 'foot' });

      expect(towTime).to.equal(null);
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

    it('ends the tow at the first circle when the climb continues', () => {
      const climbPoints = [
        { lat: 45, lng: 10, altitude: 100, airtimeInSeconds: 0 },
        { lat: 45.001, lng: 10, altitude: 150, airtimeInSeconds: 10 },
        { lat: 45.002, lng: 10, altitude: 250, airtimeInSeconds: 20 },
        { lat: 45.003, lng: 10, altitude: 350, airtimeInSeconds: 30 }
      ];
      const circlePoints = makeSquareTrack({
        baseLat: 45.003,
        baseLng: 10,
        startAltitude: 350,
        startTime: 30,
        circles: 1,
        altitudeStep: 10
      });
      const flightPoints = climbPoints.concat(circlePoints.slice(1));
      const circles = igcService.getCircles(flightPoints);
      const releaseIndex = circles[0].startIndex;
      const { towClimb, altitudeGain } = igcService.getFlightMetrics(flightPoints, { launchType: 'winch' });

      expect(circles).to.have.length(1);
      expect(towClimb).to.be.closeTo(flightPoints[releaseIndex].altitude - flightPoints[0].altitude, 0.000001);
      expect(altitudeGain).to.be.closeTo(10, 0.000001);
    });
  });
});

describe('igcService.isSledRide', () => {
  it('detects a descending flight as a sled ride', () => {
    const flightPoints = [
      { lat: 0, lng: 0, altitude: 300, airtimeInSeconds: 0 },
      { lat: 0.001, lng: 0, altitude: 250, airtimeInSeconds: 60 },
      { lat: 0.002, lng: 0, altitude: 200, airtimeInSeconds: 120 }
    ];

    expect(igcService.isSledRide(flightPoints)).to.equal(true);
  });

  it('does not detect a climbing flight as a sled ride', () => {
    const flightPoints = [
      { lat: 0, lng: 0, altitude: 100, airtimeInSeconds: 0 },
      { lat: 0.001, lng: 0, altitude: 180, airtimeInSeconds: 60 },
      { lat: 0.002, lng: 0, altitude: 250, airtimeInSeconds: 120 }
    ];

    expect(igcService.isSledRide(flightPoints)).to.equal(false);
  });

  it('uses the 50 m gain threshold', () => {
    const below = [
      { lat: 0, lng: 0, altitude: 100, airtimeInSeconds: 0 },
      { lat: 0.001, lng: 0, altitude: 140, airtimeInSeconds: 60 }
    ];
    const above = [
      { lat: 0, lng: 0, altitude: 100, airtimeInSeconds: 0 },
      { lat: 0.001, lng: 0, altitude: 160, airtimeInSeconds: 60 }
    ];

    expect(igcService.isSledRide(below)).to.equal(true);
    expect(igcService.isSledRide(above)).to.equal(false);
  });

  it('ignores the tow climb for winch launches', () => {
    const winchSled = [
      { lat: 0, lng: 0, altitude: 100, airtimeInSeconds: 0 },
      { lat: 0.001, lng: 0, altitude: 200, airtimeInSeconds: 20 },
      { lat: 0.002, lng: 0, altitude: 300, airtimeInSeconds: 40 },
      { lat: 0.003, lng: 0, altitude: 300, airtimeInSeconds: 55 },
      { lat: 0.004, lng: 0, altitude: 280, airtimeInSeconds: 70 },
      { lat: 0.005, lng: 0, altitude: 260, airtimeInSeconds: 90 }
    ];

    // The whole track gained 200 m, but nothing after the tow release.
    expect(igcService.isSledRide(winchSled, { launchType: 'winch' })).to.equal(true);
    expect(igcService.isSledRide(winchSled, { launchType: 'foot' })).to.equal(false);
  });

  it('does not flag a winch launch with a climb after the tow', () => {
    const winchThermal = [
      { lat: 0, lng: 0, altitude: 100, airtimeInSeconds: 0 },
      { lat: 0.001, lng: 0, altitude: 200, airtimeInSeconds: 20 },
      { lat: 0.002, lng: 0, altitude: 300, airtimeInSeconds: 40 },
      { lat: 0.003, lng: 0, altitude: 300, airtimeInSeconds: 55 },
      { lat: 0.004, lng: 0, altitude: 280, airtimeInSeconds: 70 },
      { lat: 0.005, lng: 0, altitude: 350, airtimeInSeconds: 90 },
      { lat: 0.006, lng: 0, altitude: 400, airtimeInSeconds: 110 }
    ];

    expect(igcService.isSledRide(winchThermal, { launchType: 'winch' })).to.equal(false);
  });

  it('does not flag a single point', () => {
    expect(igcService.isSledRide([
      { lat: 0, lng: 0, altitude: 100, airtimeInSeconds: 0 }
    ])).to.equal(false);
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
