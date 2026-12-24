/* eslint-disable */
import { expect } from 'chai';
import profiles from '../../src/services/xc-scoring-profiles';
import xcScoringService from '../../src/services/xc-scoring-service';


const pad = (value, length) => String(Math.abs(value)).padStart(length, '0');

const formatLatitude = latitude => {
  const sign = latitude < 0 ? 'S' : 'N';
  const absolute = Math.abs(latitude);
  const degrees = Math.floor(absolute);
  const minutes = Math.round((absolute - degrees) * 60000);
  return pad(degrees, 2) + pad(minutes, 5) + sign;
};

const formatLongitude = longitude => {
  const sign = longitude < 0 ? 'W' : 'E';
  const absolute = Math.abs(longitude);
  const degrees = Math.floor(absolute);
  const minutes = Math.round((absolute - degrees) * 60000);
  return pad(degrees, 3) + pad(minutes, 5) + sign;
};

const formatAltitude = altitude => (altitude < 0 ? '-' : '') + pad(altitude, 5);

const makeBRecord = point => {
  const hours = Math.floor(point.timeSeconds / 3600);
  const minutes = Math.floor((point.timeSeconds % 3600) / 60);
  const seconds = point.timeSeconds % 60;

  return `B${pad(hours, 2)}${pad(minutes, 2)}${pad(seconds, 2)}` +
    `${formatLatitude(point.lat)}${formatLongitude(point.lng)}` +
    `A${formatAltitude(point.altitude)}${formatAltitude(point.altitude)}`;
};

const makeIgc = points => [
  'AXXXRANDOM',
  'HFDTE010124',
  ...points.map(makeBRecord),
  'LXXX'
].join('\n');

const interpolate = (start, finish, steps) => {
  const points = [];
  for (let i = 0; i < steps; i++) {
    const fraction = i / steps;
    points.push({
      lat: start.lat + (finish.lat - start.lat) * fraction,
      lng: start.lng + (finish.lng - start.lng) * fraction
    });
  }
  return points;
};

const addTimes = (points, secondsPerPoint = 10) => points.map((point, index) => ({
  ...point,
  timeSeconds: index * secondsPerPoint,
  altitude: 1000
}));

const makeTurnTrack = () => {
  const start = { lat: 45, lng: 10 };
  const first = { lat: 45.1, lng: 10 };
  const second = { lat: 45.05, lng: 10.0866 };
  const points = [
    ...interpolate(start, first, 20),
    ...interpolate(first, second, 20),
    ...interpolate(second, start, 20),
    start
  ];

  return addTimes(points);
};

const makeStraightTrack = () => {
  const points = [];
  for (let i = 0; i < 60; i++) {
    points.push({ lat: 45 + i * 0.0033, lng: 10 + i * 0.0005 });
  }
  return addTimes(points);
};


describe('xcScoringService', () => {
  it('defines the supported scoring profiles', () => {
    const byId = profiles.reduce((result, profile) => {
      result[profile.id] = profile;
      return result;
    }, {});

    expect(Object.keys(byId)).to.deep.equal([ 'xcontest', 'dhvxc', 'olcphg', 'ffvl' ]);
    expect(byId.xcontest.rules).to.have.length(5);
    expect(byId.dhvxc.rules.map(rule => rule.multiplier)).to.deep.equal([ 1.5, 1.75, 2 ]);
    expect(byId.dhvxc.rules).to.have.length(3);
    expect(byId.olcphg.rules.map(rule => rule.multiplier)).to.deep.equal([ 1.5, 1.75, 2 ]);
    expect(byId.ffvl.rules.map(rule => rule.multiplier)).to.deep.equal([ 1, 1.2, 1.4 ]);
    expect(byId.ffvl.rules[1].closingDistanceFixed).to.equal(3);
    expect(byId.ffvl.minimumScore).to.equal(15);
  });

  it('scores a closed FAI triangle with every profile', function() {
    this.timeout(10000);

    const scores = xcScoringService.calculateScores(makeIgc(makeTurnTrack()));
    const byId = scores.reduce((result, profile) => {
      result[profile.id] = profile;
      return result;
    }, {});

    expect(scores).to.have.length(4);
    Object.values(byId).forEach(profile => {
      expect(profile.category).to.equal('fai');
      expect(profile.optimal).to.equal(true);
      expect(profile.score).to.be.above(0);
      expect(profile.distanceMeters).to.be.within(28000, 29500);
      expect(profile.closureMeters).to.equal(0);
      expect(profile.route.map(point => point.role)).to.deep.equal([
        'start', 'turnpoint', 'turnpoint', 'turnpoint', 'finish'
      ]);
    });

    const distanceKm = byId.xcontest.distanceMeters / 1000;
    expect(byId.xcontest.score).to.be.closeTo(distanceKm * 1.6, 0.02);
    expect(byId.dhvxc.score).to.be.closeTo(distanceKm * 2, 0.02);
    expect(byId.olcphg.score).to.be.closeTo(byId.dhvxc.score, 0.001);
    expect(byId.ffvl.score).to.be.closeTo(distanceKm * 1.4, 0.02);
  });

  it('keeps route points in track order and within the flight', function() {
    this.timeout(10000);

    const track = makeTurnTrack();
    const scores = xcScoringService.calculateScores(makeIgc(track));

    scores.forEach(profile => {
      const indexes = profile.route.map(point => point.index);
      indexes.forEach(index => {
        expect(index).to.be.within(0, track.length - 1);
      });
      indexes.forEach((index, position) => {
        if (position > 0) {
          expect(index).to.be.at.least(indexes[position - 1]);
        }
      });
    });
  });

  it('scores free distance when the flight does not form a triangle', function() {
    this.timeout(10000);

    const scores = xcScoringService.calculateScores(makeIgc(makeStraightTrack()));
    const xcontest = scores.find(profile => profile.id === 'xcontest');
    const dhvxc = scores.find(profile => profile.id === 'dhvxc');

    expect(xcontest.category).to.equal('od');
    expect(xcontest.categoryName).to.equal('Free Flight');
    expect(xcontest.distanceMeters).to.be.within(21000, 22500);
    expect(xcontest.closureMeters).to.equal(0);
    expect(dhvxc.score).to.be.closeTo(xcontest.score * 1.5, 0.02);
    expect(xcontest.route[0].role).to.equal('start');
    expect(xcontest.route[xcontest.route.length - 1].role).to.equal('finish');
  });

  it('starts scoring at the tow release index', function() {
    this.timeout(10000);

    const scores = xcScoringService.calculateScores(makeIgc(makeStraightTrack()), { startIndex: 10 });

    scores.forEach(profile => {
      profile.route.forEach(point => {
        expect(point.index).to.be.at.least(10);
      });
    });
  });

  it('builds the flat flight fields stored in the database', function() {
    this.timeout(10000);

    const scores = xcScoringService.calculateScores(makeIgc(makeTurnTrack()));
    const metrics = xcScoringService.getStoredMetrics(scores);
    const byId = scores.reduce((result, profile) => {
      result[profile.id] = profile;
      return result;
    }, {});

    expect(metrics.xcDistance).to.equal(byId.xcontest.distanceMeters);
    expect(metrics.xcCategory).to.equal(byId.xcontest.categoryName);
    expect(metrics.xcScoreXcontest).to.equal(byId.xcontest.score);
    expect(metrics.xcScoreDhvxc).to.equal(byId.dhvxc.score);
    expect(metrics.xcScoreOlcphg).to.equal(byId.olcphg.score);
    expect(metrics.xcScoreFfvl).to.equal(byId.ffvl.score);
    expect(JSON.parse(metrics.xcResults)).to.deep.equal(scores);
  });

  it('stores null instead of zero for unscored profiles', () => {
    const metrics = xcScoringService.getStoredMetrics([
      { id: 'xcontest', score: null, distanceMeters: null, categoryName: null },
      { id: 'dhvxc', score: null },
      { id: 'olcphg', score: null },
      { id: 'ffvl', score: null }
    ]);

    expect(metrics.xcDistance).to.equal(null);
    expect(metrics.xcCategory).to.equal(null);
    expect(metrics.xcScoreXcontest).to.equal(null);
    expect(metrics.xcScoreDhvxc).to.equal(null);
    expect(metrics.xcScoreOlcphg).to.equal(null);
    expect(metrics.xcScoreFfvl).to.equal(null);
  });

});
