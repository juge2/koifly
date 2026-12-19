import { expect } from 'chai';
import dataService from '../../src/services/data-service';
import { createStatsCalculator, getStatsVisibility, setStatsVisibility } from '../../src/services/map-stats-service';
import uiStateService from '../../src/services/ui-state-service';


const STATS_STORAGE_KEY = 'koifly-map-stats-visible';
const LEGACY_STATS_STORAGE_KEY = 'koifly-cesium-stats-visible';

const createStorageMock = () => {
  const data = {};
  return {
    getItem: key => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = String(value);
    },
    removeItem: key => {
      delete data[key];
    }
  };
};


const makeFlightPoints = () => [
  { lat: 48, lng: 11, altitude: 1000, gpsAltitude: null, airtimeInSeconds: 0, timeInSeconds: 42840 },
  { lat: 48.001, lng: 11, altitude: 1002, gpsAltitude: null, airtimeInSeconds: 30, timeInSeconds: 42870 },
  { lat: 48.002, lng: 11, altitude: 1004, gpsAltitude: null, airtimeInSeconds: 60, timeInSeconds: 42900 }
];


describe('map-stats-service', () => {
  const originalPilot = dataService.store.pilot;

  beforeEach(() => {
    uiStateService.reset();
    Object.defineProperty(window, 'localStorage', {
      value: createStorageMock(),
      configurable: true,
      writable: true
    });
    dataService.store.pilot = { altitudeUnit: 'meters', distanceUnit: 'kilometers' };
  });

  afterEach(() => {
    dataService.store.pilot = originalPilot;
    uiStateService.reset();
  });

  describe('createStatsCalculator', () => {
    it('returns current point rows for the given index', () => {
      const calculator = createStatsCalculator();
      const rows = calculator.getRows(makeFlightPoints(), 0, {
        flightTime: '11:53:00',
        terrainProfile: { samples: [{ t: 0, e: 900 }, { t: 60, e: 900 }] }
      });

      const byLabel = {};
      rows.forEach(row => {
        byLabel[row.label] = row.value;
      });

      expect(rows.map(row => row.label)).to.deep.equal([
        'Local time',
        'Speed',
        'Ground speed',
        'Climb / sink',
        'Bearing',
        'Position',
        'Altitude',
        'Height AGL',
        'Terrain'
      ]);
      expect(byLabel['Local time']).to.equal('11:53:00');
      expect(byLabel.Speed).to.equal('0 km/h');
      expect(byLabel['Ground speed']).to.match(/^\d+ km\/h$/);
      expect(byLabel.Position).to.equal('48.00000, 11.00000');
      expect(byLabel.Altitude).to.equal('1000 m');
      expect(byLabel['Height AGL']).to.equal('100 m');
      expect(byLabel.Terrain).to.equal('900 m');
    });

    it('moves the local time with the point airtime', () => {
      const calculator = createStatsCalculator();
      const rows = calculator.getRows(makeFlightPoints(), 2, {
        flightTime: '11:53:00',
        terrainProfile: null
      });
      const localTime = rows.find(row => row.label === 'Local time');

      expect(localTime.value).to.equal('11:54:00');
    });

    it('falls back to UTC and skips terrain rows without a profile', () => {
      const calculator = createStatsCalculator();
      const rows = calculator.getRows(makeFlightPoints(), 1, {});
      const labels = rows.map(row => row.label);

      expect(labels).to.include('Time (UTC)');
      expect(labels).to.not.include('Height AGL');
      expect(labels).to.not.include('Terrain');
    });

    it('clamps out-of-range indexes and handles empty tracks', () => {
      const calculator = createStatsCalculator();

      expect(calculator.getRows(makeFlightPoints(), 99, {}).find(row => row.label === 'Position').value)
        .to.equal('48.00200, 11.00000');
      expect(calculator.getRows(null, 0, {})).to.equal(null);
      expect(calculator.getRows([], 0, {})).to.equal(null);
    });
  });

  describe('stats visibility', () => {
    it('is visible by default', () => {
      expect(getStatsVisibility()).to.equal(true);
    });

    it('remembers the shared preference', () => {
      setStatsVisibility(false);

      expect(uiStateService.getSetting('mapStatsVisible')).to.equal(false);
      expect(window.localStorage.getItem(STATS_STORAGE_KEY)).to.equal(null);
      expect(getStatsVisibility()).to.equal(false);
    });

    it('reads the preference stored by older releases', () => {
      window.localStorage.setItem(LEGACY_STATS_STORAGE_KEY, 'false');

      expect(getStatsVisibility()).to.equal(false);
    });

    it('prefers the new preference over the legacy one', () => {
      window.localStorage.setItem(LEGACY_STATS_STORAGE_KEY, 'false');
      window.localStorage.setItem(STATS_STORAGE_KEY, 'true');

      expect(getStatsVisibility()).to.equal(true);
    });
  });
});
