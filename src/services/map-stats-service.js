import Altitude from '../utils/altitude';
import dataService from './data-service';
import terrainProfileService from './terrain-profile-service';
import TrackVisualizationService from './track-visualization-service';


const GROUND_SPEED_SMOOTHING = 10;
const STATS_STORAGE_KEY = 'koifly-map-stats-visible';
// Older releases stored the 3D stats visibility under this key.
const LEGACY_STATS_STORAGE_KEY = 'koifly-cesium-stats-visible';


function formatClockTime(secondsInDay) {
  const total = ((Math.floor(secondsInDay) % 86400) + 86400) % 86400;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = value => value.toString().padStart(2, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(secs)}`;
}


function parseFlightTime(flightTime) {
  const parts = String(flightTime).split(':');
  const hours = parseInt(parts[0], 10) || 0;
  const minutes = parseInt(parts[1], 10) || 0;
  const seconds = parseInt(parts[2], 10) || 0;
  return hours * 3600 + minutes * 60 + seconds;
}


/**
 * Shared visibility preference for the current-point stats panel, used by both
 * the 2D map and the 3D replay.
 * @returns {boolean}
 */
export function getStatsVisibility() {
  try {
    const stored = window.localStorage.getItem(STATS_STORAGE_KEY);
    if (stored !== null) {
      return stored === 'true';
    }
    const legacy = window.localStorage.getItem(LEGACY_STATS_STORAGE_KEY);
    if (legacy !== null) {
      return legacy === 'true';
    }
  } catch (e) { /* ignore */ }
  return true;
}


/**
 * @param {boolean} isVisible
 */
export function setStatsVisibility(isVisible) {
  try {
    window.localStorage.setItem(STATS_STORAGE_KEY, String(isVisible));
  } catch (e) { /* ignore */ }
}


/**
 * Builds the "current point" stats shown by the map overlay. Caches the
 * smoothed speed and lift arrays per track, so moving the highlighted point
 * doesn't recompute the whole track.
 * @returns {{getRows: function(Array<object>, number, object): (Array<object>|null)}}
 */
export function createStatsCalculator() {
  let cachedPoints = null;
  let speedValues = [];
  let groundSpeedValues = [];
  let liftValues = [];

  function ensureValues(flightPoints) {
    if (cachedPoints === flightPoints) {
      return;
    }
    cachedPoints = flightPoints;
    speedValues = TrackVisualizationService.getSpeedValues(flightPoints);
    groundSpeedValues = TrackVisualizationService.getSmoothedValues(
      speedValues,
      GROUND_SPEED_SMOOTHING
    );
    liftValues = TrackVisualizationService.getLiftValues(flightPoints);
  }

  return {
    /**
     * @param {Array<object>} flightPoints
     * @param {number} index - track point index
     * @param {object} [options]
     * @param {string} [options.flightTime] - flight start time (HH:MM:SS)
     * @param {object} [options.terrainProfile]
     * @returns {Array<{label: string, value: string}>|null}
     */
    getRows(flightPoints, index, options = {}) {
      if (!flightPoints || !flightPoints.length) {
        return null;
      }

      ensureValues(flightPoints);

      const safeIndex = Math.min(
        Math.max(0, Number.isFinite(index) ? index : 0),
        flightPoints.length - 1
      );
      const point = flightPoints[safeIndex];
      const nextPoint = flightPoints[Math.min(safeIndex + 5, flightPoints.length - 1)];
      const pilot = (dataService.store && dataService.store.pilot) || {};
      const altitudeUnit = pilot.altitudeUnit || 'meters';
      const distanceUnit = pilot.distanceUnit || 'kilometers';
      const speedUnit = TrackVisualizationService.getSpeedUnitLabel(distanceUnit);
      const liftUnit = TrackVisualizationService.getLiftUnitLabel(altitudeUnit);

      const speed = TrackVisualizationService.getSpeedInPilotUnits(
        speedValues[safeIndex] || 0,
        distanceUnit
      );
      const groundSpeed = TrackVisualizationService.getSpeedInPilotUnits(
        groundSpeedValues[safeIndex] || 0,
        distanceUnit
      );
      const lift = TrackVisualizationService.getLiftInPilotUnits(
        liftValues[safeIndex] || 0,
        altitudeUnit
      );
      const liftDigits = liftUnit === 'm/s' ? 1 : 0;
      const liftText = `${lift > 0 ? '+' : ''}${lift.toFixed(liftDigits)} ${liftUnit}`;

      const bearingDegrees = (
        TrackVisualizationService.getBearingRadians(point, nextPoint) * 180 / Math.PI +
        360
      ) % 360;

      const hasGpsAltitude = point.gpsAltitude !== null && point.gpsAltitude !== undefined;
      const altitudeMeters = hasGpsAltitude ? point.gpsAltitude : point.altitude;
      const altitude = Math.round(Altitude.getAltitudeInGivenUnits(altitudeMeters, altitudeUnit));
      const altitudeUnitShort = Altitude.altitudeUnitsShort[altitudeUnit] || 'm';
      const altitudeLabel = hasGpsAltitude ? 'GPS altitude' : 'Altitude';

      const terrainElevation = terrainProfileService.getElevationAt(
        options.terrainProfile,
        point.airtimeInSeconds
      );
      let agl = null;
      let terrain = null;
      if (terrainElevation !== null) {
        agl = Math.max(0, Math.round(
          Altitude.getAltitudeInGivenUnits(altitudeMeters - terrainElevation, altitudeUnit)
        ));
        terrain = Math.round(Altitude.getAltitudeInGivenUnits(terrainElevation, altitudeUnit));
      }

      const localTime = options.flightTime
        ? formatClockTime(parseFlightTime(options.flightTime) + point.airtimeInSeconds)
        : null;

      const rows = [
        {
          label: localTime ? 'Local time' : 'Time (UTC)',
          value: localTime || formatClockTime(point.timeInSeconds)
        },
        { label: 'Speed', value: `${Math.round(speed)} ${speedUnit}` },
        { label: 'Ground speed', value: `${Math.round(groundSpeed)} ${speedUnit}` },
        { label: 'Climb / sink', value: liftText },
        {
          label: 'Bearing',
          value: `${Math.round(bearingDegrees)}° (${TrackVisualizationService.getCardinalDirection(bearingDegrees)})`
        },
        { label: 'Position', value: `${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}` },
        { label: altitudeLabel, value: `${altitude} ${altitudeUnitShort}` }
      ];

      if (agl !== null) {
        rows.push({ label: 'Height AGL', value: `${agl} ${altitudeUnitShort}` });
        rows.push({ label: 'Terrain', value: `${terrain} ${altitudeUnitShort}` });
      }

      return rows;
    }
  };
}
