import dataService from './data-service';
import Altitude from '../utils/altitude';
import Distance from '../utils/distance';
import errorTypes from '../errors/error-types';
import KoiflyError from '../errors/error';
import SiteModel from '../models/site';
import Util from '../utils/util';

// Altitude gain ignores smaller altitude variations to filter out GPS noise (meters).
const ALTITUDE_GAIN_THRESHOLD = 2;
// A flight that gains no more than this after the tow is a sled ride (meters).
const SLED_RIDE_MAX_GAIN = 50;
// How long after the flight start a tow climb may begin (seconds).
const TOW_START_MAX_TIME = 300;
// How long after the flight start a tow release may happen (seconds).
const TOW_RELEASE_MAX_TIME = 600;
// Minimal altitude increase above the start altitude to recognize a tow climb (meters).
const TOW_START_MIN_GAIN = 20;
// Minimal altitude gain from the start to the release to recognize a tow climb (meters).
const TOW_MIN_GAIN = 50;
// Altitude drop from the highest point which signals a tow release (meters).
const TOW_RELEASE_DROP = 20;
// Altitude range considered a plateau (meters).
const TOW_PLATEAU_RANGE = 10;
// How long altitude should stay on a plateau or below it to signal a tow release (seconds).
const TOW_PLATEAU_DURATION = 15;
const CIRCLE_MIN_SEGMENT_DISTANCE = 3;
const CIRCLE_MIN_TURN = 0.5;
const CIRCLE_MIN_SEGMENTS = 4;
const CIRCLE_SAMPLE_SECONDS = 3;
const CIRCLE_OPPOSITE_TURN_MARGIN = 40;
const CIRCLE_OPPOSITE_SEGMENTS_MARGIN = 2;
const CIRCLE_THERMAL_CLIMB_RATE = 0.3;
const CIRCLE_DOWN_CLIMB_RATE = -0.3;
const CIRCLE_SPIRAL_CLIMB_RATE = -5;
const MIN_THERMAL_CIRCLES = 2;
// Minimal altitude gain that makes a run of thermal circles a thermal event (meters).
const MIN_THERMAL_GAIN = 50;
const THERMAL_MAX_GAP_SECONDS = 60;
const THERMAL_PLATEAU_RANGE = 10;
const THERMAL_PLATEAU_DURATION = 60;
const THERMAL_RELEASE_DROP = 20;
// How long a sink deeper than THERMAL_RELEASE_DROP may last before the thermal ends (seconds).
const THERMAL_SHORT_SINK_DURATION = 45;
// Deepest sink that can still be part of the same thermal (meters).
const THERMAL_MAX_SINK = 45;
const VERTICAL_SPEED_WINDOW = 10;
const METERS_PER_DEGREE_LAT = 111320;

/**
 * @name igcService
 * @description
 * Service for parsing IGC textual data.
 * @see http://vali.fai-civl.org/documents/IGC-Spec_v1.00.pdf
 *
 * @typedef {Object} igcRecord
 * @property {number} airtimeInSeconds – Number of seconds from the beginning of the flight.
 * @property {number} altitude – Altitude in meters.
 * @property {number} altInPilotUnit – Altitude in pilot's unit. ??? do I need it here or I can calculate it on the fly?
 * @property {number} lat – Latitude.
 * @property {number} lng – Longitude.
 * @property {number} timeInSeconds – Time in seconds starting from the beginning of the day in UTC.
 */
const igcService = {
  /**
   * @typedef {Object} ParsedIgc
   * @property {string|null} date – Date in yyyy-mm-dd format.
   * @property {string|null} [time] – Time in HH:MM format.
   * @property {string|null} [tz] – Time Zone as specified in Unicode CLDR project, it's a user-friendly string.
 * @property {igcRecord[]} flightPoints
 * @property {number} maxAltitude
 * @property {number} minAltitude
 * @property {number} airtime
 * @property {string} [siteId] – id of the nearest site from the pilot's library.
 * @property {boolean} isSledRide – Whether the flight gained no altitude after launch/tow.
 *
 * Parses IGC file into list of flight points with IGC B record (Fixed record) information.
 * Extract date, airtime, max altitude, and nearest site from the records.
 * @param {string} igcFileText – IGC file content as text.
 * @return {Promise<ParsedIgc>} – Parsed igc file or error.
 */
  parseIgc(igcFileText) {
    const records = igcFileText.split('\n');
    const startIndex = this.findStartIndex(records);
    const gpsAltIndexes = this.findGpsAltitudeIndexes(records);

    const fixedRecords = records.filter((record, index) => {
      return (index > startIndex) && record.startsWith('B');
    });

    if (!fixedRecords.length) {
      return Promise.reject(new KoiflyError(errorTypes.VALIDATION_ERROR, 'No flight records in IGC file.'));
    }

    const {
      flightPoints,
      maxAltitude,
      minAltitude
    } = this.getIgcTrackDetailsFromBRecords(fixedRecords, gpsAltIndexes);

    const firstRecord = flightPoints[0];
    const lastRecord = flightPoints[flightPoints.length - 1];
    const airtimeInMinutes = Math.ceil(lastRecord.airtimeInSeconds / 60);
    const nearestSite = this.findNearestSite(firstRecord.lat, firstRecord.lng) || {};
    const siteId = nearestSite.id ? nearestSite.id.toString() : null;
    const launchType = siteId ? SiteModel.getLaunchType(siteId) : 'foot';

    return this.findFlightDate(records, firstRecord.timeInSeconds, firstRecord.lat, firstRecord.lng)
      .then(({ date, time, tz }) => {
        return {
          date,
          time,
          tz,
          flightPoints,
          maxAltitude,
          minAltitude,
          airtime: airtimeInMinutes,
          siteId,
          isSledRide: this.isSledRide(flightPoints, { launchType })
        };
      });
  },

  /**
   * Returns flight points and their overall altitude stats.
   * @param {string} igcFileText – IGC file content as text.
   * @param {string} [altitudeUnit] – Altitude unit for altitude stats. Defaults to the pilot's unit.
   * @return {{flightPoints: igcRecord[], maxAltitude: number, minAltitude: number}}
   */
  getIgcTrackDetails(igcFileText, altitudeUnit) {
    const records = igcFileText.split('\n');
    const startIndex = this.findStartIndex(records);
    const gpsAltIndexes = this.findGpsAltitudeIndexes(records);
    const fixedRecords = records.filter((record, index) => {
      return (index > startIndex) && record.startsWith('B');
    });
    return this.getIgcTrackDetailsFromBRecords(fixedRecords, gpsAltIndexes, altitudeUnit);
  },

  /**
   * Returns B records of an IGC file with their decoded values and line indexes.
   * @param {string} igcFileText – IGC file content as text.
   * @return {{
   *   records: Array<{
   *     index: number,
   *     lineIndex: number,
   *     raw: string,
   *     lineSuffix: string,
   *     timeInSeconds: number,
   *     lat: number,
   *     lng: number,
   *     validity: string,
   *     pressureAltitude: number,
   *     gpsAltitude: number|null,
   *     altitude: number
   *   }>,
   *   gpsAltIndexes: {start: number, end: number}|null
   * }}
   */
  getBRecordsDetails(igcFileText) {
    const lines = igcFileText.split('\n');
    const startIndex = this.findStartIndex(lines);
    const gpsAltIndexes = this.findGpsAltitudeIndexes(lines);
    const fixedRecords = lines
      .slice(startIndex + 1)
      .filter(line => line.startsWith('B'))
      .map(line => line.endsWith('\r') ? line.slice(0, -1) : line);
    const useGpsAltitude = !this.hasPressureAltitudeData(fixedRecords) && Boolean(gpsAltIndexes);
    const records = [];

    lines.forEach((line, lineIndex) => {
      if (lineIndex <= startIndex || !line.startsWith('B')) {
        return;
      }

      const lineSuffix = line.endsWith('\r') ? '\r' : '';
      const raw = lineSuffix ? line.slice(0, -1) : line;
      const decoded = this.decodeBRecord(raw, gpsAltIndexes, useGpsAltitude);

      records.push(Object.assign({}, decoded, {
        index: records.length,
        lineIndex,
        raw,
        lineSuffix
      }));
    });

    return { records, gpsAltIndexes };
  },

  /**
   * Decodes a B record into editable values.
   * @param {string} BRecord – IGC B record (Fixed record).
   * @param {{start:number, end:number}|null} gpsAltIndexes – Indexes of GPS altitude in B record.
   * @param {boolean} [useGpsAltitude] – Whether GPS altitude is the altitude source for the whole flight.
   * @return {{
   *   timeInSeconds: number,
   *   lat: number,
   *   lng: number,
   *   validity: string,
   *   pressureAltitude: number,
   *   gpsAltitude: number|null,
   *   altitude: number
   * }}
   */
  decodeBRecord(BRecord, gpsAltIndexes, useGpsAltitude = false) {
    const minLength = gpsAltIndexes ? Math.max(35, gpsAltIndexes.end) : 35;
    if (!BRecord || !BRecord.startsWith('B') || BRecord.length < minLength) {
      throw new KoiflyError(
        errorTypes.VALIDATION_ERROR,
        `Flight record should start with "B" and contain at least ${minLength} characters.`
      );
    }

    const timeString = BRecord.substr(1, 6);
    const latString = BRecord.substr(7, 8);
    const lngString = BRecord.substr(15, 9);
    if (!/^\d{6}$/.test(timeString) ||
      !/^\d{7}[NS]$/.test(latString) ||
      !/^\d{8}[EW]$/.test(lngString)
    ) {
      throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'Flight record has invalid time or coordinates.');
    }

    const hours = Number(timeString.substr(0, 2));
    const minutes = Number(timeString.substr(2, 2));
    const seconds = Number(timeString.substr(4, 2));
    if (hours > 23 || minutes > 59 || seconds > 59) {
      throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'Flight record has invalid time.');
    }

    const { timeInSeconds } = this.getAirtimeFromBRecord(BRecord);
    const { lat, lng } = this.getDecimalCoordsFromBRecord(BRecord);
    const pressureAltitude = this.parseBRecordAltitude(BRecord.substr(25, 5));
    const gpsAltitude = gpsAltIndexes
      ? this.parseBRecordAltitude(BRecord.substring(gpsAltIndexes.start, gpsAltIndexes.end))
      : null;

    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'Flight record has coordinates out of range.');
    }

    return {
      timeInSeconds,
      lat,
      lng,
      validity: BRecord[24],
      pressureAltitude,
      gpsAltitude,
      altitude: this.getAltitudeFromBRecord(BRecord, gpsAltIndexes, useGpsAltitude)
    };
  },

  /**
   * Encodes edited values back into a B record, preserving all unedited fields.
   * @param {string} BRecord – Original IGC B record (Fixed record).
   * @param {object} changes – Values to replace.
   * @param {number} [changes.timeInSeconds]
   * @param {number} [changes.lat]
   * @param {number} [changes.lng]
   * @param {number} [changes.pressureAltitude]
   * @param {number|null} [changes.gpsAltitude]
   * @param {{start:number, end:number}|null} gpsAltIndexes – Indexes of GPS altitude in B record.
   * @return {string} – Updated B record.
   */
  encodeBRecord(BRecord, changes = {}, gpsAltIndexes) {
    const decoded = this.decodeBRecord(BRecord, gpsAltIndexes);
    const timeInSeconds = changes.timeInSeconds !== undefined ? changes.timeInSeconds : decoded.timeInSeconds;
    const lat = changes.lat !== undefined ? changes.lat : decoded.lat;
    const lng = changes.lng !== undefined ? changes.lng : decoded.lng;
    const pressureAltitude = changes.pressureAltitude !== undefined
      ? changes.pressureAltitude
      : decoded.pressureAltitude;
    const gpsAltitude = changes.gpsAltitude !== undefined ? changes.gpsAltitude : decoded.gpsAltitude;

    const replaceRange = (value, start, end, replacement) => {
      return value.substring(0, start) + replacement + value.substring(end);
    };

    let encoded = BRecord;
    encoded = replaceRange(encoded, 1, 7, this.formatTimeOfDay(timeInSeconds));
    encoded = replaceRange(encoded, 7, 15, this.formatCoordinate(lat, true));
    encoded = replaceRange(encoded, 15, 24, this.formatCoordinate(lng, false));
    encoded = replaceRange(encoded, 25, 30, this.formatAltitudeField(pressureAltitude, 5));

    if (gpsAltIndexes && gpsAltitude !== null) {
      const width = gpsAltIndexes.end - gpsAltIndexes.start;
      encoded = replaceRange(
        encoded,
        gpsAltIndexes.start,
        gpsAltIndexes.end,
        this.formatAltitudeField(gpsAltitude, width)
      );
    }

    return encoded;
  },

  /**
   * Formats seconds from the beginning of a day as IGC time (HHMMSS).
   * @param {number} timeInSeconds
   * @return {string}
   */
  formatTimeOfDay(timeInSeconds) {
    const secondsInDay = 24 * 60 * 60;
    const totalSeconds = Math.round(Number(timeInSeconds));
    if (!Number.isFinite(totalSeconds)) {
      throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'Time should be a number.');
    }

    let normalized = totalSeconds % secondsInDay;
    if (normalized < 0) {
      normalized += secondsInDay;
    }

    const hours = Math.floor(normalized / 3600);
    const minutes = Math.floor((normalized % 3600) / 60);
    const seconds = normalized % 60;
    return `${hours.toString().padStart(2, '0')}${minutes.toString().padStart(2, '0')}${seconds.toString().padStart(2, '0')}`;
  },

  /**
   * Formats decimal coordinates as IGC latitude/longitude.
   * @param {number} coordinate
   * @param {boolean} [isLatitude]
   * @return {string}
   */
  formatCoordinate(coordinate, isLatitude = false) {
    const value = Number(coordinate);
    const limit = isLatitude ? 90 : 180;
    if (!Number.isFinite(value) || Math.abs(value) > limit) {
      throw new KoiflyError(
        errorTypes.VALIDATION_ERROR,
        `${isLatitude ? 'Latitude' : 'Longitude'} should be between -${limit} and ${limit}.`
      );
    }

    const absolute = Math.abs(value);
    let degrees = Math.floor(absolute);
    let thousandths = Math.round((absolute - degrees) * 60 * 1000);
    if (thousandths >= 60000) {
      degrees += 1;
      thousandths = 0;
    }
    if (degrees > limit) {
      throw new KoiflyError(
        errorTypes.VALIDATION_ERROR,
        `${isLatitude ? 'Latitude' : 'Longitude'} should be between -${limit} and ${limit}.`
      );
    }

    const degreesWidth = isLatitude ? 2 : 3;
    const degreesString = degrees.toString().padStart(degreesWidth, '0');
    const minutesString = Math.floor(thousandths / 1000).toString().padStart(2, '0');
    const thousandthsString = (thousandths % 1000).toString().padStart(3, '0');
    let direction;
    if (isLatitude) {
      direction = value < 0 ? 'S' : 'N';
    } else {
      direction = value < 0 ? 'W' : 'E';
    }

    return `${degreesString}${minutesString}${thousandthsString}${direction}`;
  },

  /**
   * Formats an altitude as a fixed-width IGC field.
   * @param {number} altitude
   * @param {number} width
   * @return {string}
   */
  formatAltitudeField(altitude, width) {
    const value = Math.round(Number(altitude));
    if (!Number.isFinite(value)) {
      throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'Altitude should be a number.');
    }

    const max = Math.pow(10, width) - 1;
    const min = -Math.pow(10, width - 1) + 1;
    if (value > max || value < min) {
      throw new KoiflyError(
        errorTypes.VALIDATION_ERROR,
        `Altitude should be between ${min} and ${max} meters.`
      );
    }

    return value < 0
      ? `-${Math.abs(value).toString().padStart(width - 1, '0')}`
      : value.toString().padStart(width, '0');
  },

  /**
   * Parses an altitude field from a B record.
   * @param {string} value
   * @return {number}
   */
  parseBRecordAltitude(value) {
    const trimmed = value.trim();
    if (!trimmed) {
      return 0;
    }

    const altitude = Number(trimmed);
    if (!Number.isFinite(altitude)) {
      throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'Flight record has invalid altitude.');
    }
    return altitude;
  },

  /**
   * Given a list of B records, it returns parsed flight points and altitude stats of those records.
   * @param {string[]} fixedRecords
   * @param {{start: number, end: number}|null} gpsAltIndexes – At what position in a B record,
   * we can find a number corresponded to GPS altitude.
   * @param {string} [altitudeUnit] – Altitude unit for altitude stats. Defaults to the pilot's unit.
   * @return {{flightPoints: igcRecord[], maxAltitude: number, minAltitude: number}}
   */
  getIgcTrackDetailsFromBRecords(fixedRecords, gpsAltIndexes, altitudeUnit) {
    let flightStartTimeSeconds;
    let maxAltitude = 0;
    let minAltitude = 0;
    const useGpsAltitude = !this.hasPressureAltitudeData(fixedRecords) && Boolean(gpsAltIndexes);
    const parsedFixedRecords = fixedRecords.map((record, index) => {
      const { airtimeInSeconds, timeInSeconds } = this.getAirtimeFromBRecord(record, flightStartTimeSeconds);
      if (index === 0) {
        flightStartTimeSeconds = timeInSeconds;
      }

      const { lat, lng } = this.getDecimalCoordsFromBRecord(record);
      const altitude = this.getAltitudeFromBRecord(record, gpsAltIndexes, useGpsAltitude);
      const altInPilotUnit = altitudeUnit
        ? Altitude.getAltitudeInGivenUnits(altitude, altitudeUnit)
        : Altitude.getAltitudeInPilotUnits(altitude);

      maxAltitude = (!maxAltitude || maxAltitude < altInPilotUnit) ? altInPilotUnit : maxAltitude;
      minAltitude = (!minAltitude || minAltitude > altInPilotUnit) ? altInPilotUnit : minAltitude;

      return {
        altitude, // in meters
        altInPilotUnit,
        lat,
        lng,
        airtimeInSeconds, // time in seconds starting from the beginning of the flight
        timeInSeconds // time in seconds starting from the beginning of a day (in UTC)
      };
    });

    // If min altitude is less than zero, a vario was not adjusted to atmospheric pressure before the flight,
    // thus make adjustment now by increasing altitude of each flight point so min altitude equals zero.
    if (minAltitude < 0) {
      const incrementInPilotUnit = Math.abs(minAltitude);
      maxAltitude += incrementInPilotUnit;
      minAltitude += incrementInPilotUnit;
      parsedFixedRecords.forEach(point => {
        point.altInPilotUnit += incrementInPilotUnit;
      });
    }

    return {
      flightPoints: parsedFixedRecords,
      maxAltitude,
      minAltitude
    };
  },

  /**
   * Computes ground distance, average ground speed and altitude gain for a flight.
   * Ground distance sums horizontal track segments and is returned in meters,
   * average ground speed in meters per second, altitude gain in meters.
   * For winch launches altitude gain can exclude the initial tow climb.
   * Tow climb is the altitude gained during towing and is only set for winch launches.
   * @param {igcRecord[]} flightPoints
   * @param {object} [options]
   * @param {string} [options.launchType] – 'winch' or 'foot'.
   * @param {boolean} [options.excludeTowClimb] – Whether to exclude the initial winch tow climb.
   * @return {{groundDistance: number, averageGroundSpeed: number|null, altitudeGain: number, towClimb: number|null, towTime: number|null}}
   */
  getFlightMetrics(flightPoints, { launchType = 'foot', excludeTowClimb = true, circles } = {}) {
    let groundDistance = 0;

    for (let i = 1; i < flightPoints.length; i++) {
      const previousPoint = flightPoints[i - 1];
      const point = flightPoints[i];
      groundDistance += Distance.getDistance(previousPoint.lat, previousPoint.lng, point.lat, point.lng);
    }

    const airtimeInSeconds = flightPoints.length
      ? flightPoints[flightPoints.length - 1].airtimeInSeconds - flightPoints[0].airtimeInSeconds
      : 0;
    const averageGroundSpeed = (airtimeInSeconds > 0) ? groundDistance / airtimeInSeconds : null;
    const isWinchLaunch = launchType === 'winch';
    const detectedCircles = isWinchLaunch ? (circles || this.getCircles(flightPoints)) : [];
    const towReleaseIndex = isWinchLaunch ? this.findTowReleaseIndex(flightPoints, detectedCircles) : 0;
    const gainStartIndex = (isWinchLaunch && excludeTowClimb) ? towReleaseIndex : 0;

    return {
      groundDistance,
      averageGroundSpeed,
      altitudeGain: this.getAltitudeGain(flightPoints, gainStartIndex),
      towClimb: isWinchLaunch ? this.getTowClimb(flightPoints, towReleaseIndex) : null,
      towTime: (isWinchLaunch && towReleaseIndex > 0)
        ? flightPoints[towReleaseIndex].airtimeInSeconds - flightPoints[0].airtimeInSeconds
        : null
    };
  },

  getBearing(startPoint, endPoint) {
    const toRadians = Math.PI / 180;
    const lat1 = startPoint.lat * toRadians;
    const lat2 = endPoint.lat * toRadians;
    const lngDiff = (endPoint.lng - startPoint.lng) * toRadians;
    const y = Math.sin(lngDiff) * Math.cos(lat2);
    const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(lngDiff);
    return Math.atan2(y, x) / toRadians;
  },

  normalizeTurn(turn) {
    let normalized = turn % 360;
    if (normalized > 180) {
      normalized -= 360;
    } else if (normalized < -180) {
      normalized += 360;
    }
    return normalized;
  },

  getCircleType(climbRate) {
    if (climbRate > CIRCLE_THERMAL_CLIMB_RATE) {
      return 'thermal';
    }
    if (climbRate <= CIRCLE_SPIRAL_CLIMB_RATE) {
      return 'spiral';
    }
    if (climbRate < CIRCLE_DOWN_CLIMB_RATE) {
      return 'down';
    }
    return 'flat';
  },

  getCircleTrackPoints(flightPoints) {
    const trackPoints = [];
    let index = 0;
    let nextTime = flightPoints[0].airtimeInSeconds;

    while (index < flightPoints.length) {
      while (index < flightPoints.length && flightPoints[index].airtimeInSeconds < nextTime) {
        index++;
      }
      if (index >= flightPoints.length) {
        break;
      }

      trackPoints.push({ index, point: flightPoints[index] });
      nextTime = flightPoints[index].airtimeInSeconds + CIRCLE_SAMPLE_SECONDS;
      index++;
    }

    return trackPoints;
  },

  getCircleDiameter(flightPoints, startIndex, endIndex) {
    const points = flightPoints.slice(startIndex, endIndex + 1);
    if (points.length < 3) {
      return null;
    }

    const startPoint = points[0];
    const endPoint = points[points.length - 1];
    const duration = endPoint.airtimeInSeconds - startPoint.airtimeInSeconds;
    if (duration <= 0) {
      return null;
    }

    const lngScale = METERS_PER_DEGREE_LAT * Math.cos(startPoint.lat * Math.PI / 180);
    const windX = (endPoint.lng - startPoint.lng) * lngScale / duration;
    const windY = (endPoint.lat - startPoint.lat) * METERS_PER_DEGREE_LAT / duration;
    const correctedPoints = points.map(point => {
      const time = point.airtimeInSeconds - startPoint.airtimeInSeconds;
      return {
        x: (point.lng - startPoint.lng) * lngScale - windX * time,
        y: (point.lat - startPoint.lat) * METERS_PER_DEGREE_LAT - windY * time
      };
    });

    const centerX = correctedPoints.reduce((sum, point) => sum + point.x, 0) / correctedPoints.length;
    const centerY = correctedPoints.reduce((sum, point) => sum + point.y, 0) / correctedPoints.length;
    const radius = correctedPoints.reduce((sum, point) => {
      return sum + Math.hypot(point.x - centerX, point.y - centerY);
    }, 0) / correctedPoints.length;

    return radius * 2;
  },

  getVerticalSpeedRange(flightPoints, startIndex, endIndex) {
    const duration = flightPoints[endIndex].airtimeInSeconds - flightPoints[startIndex].airtimeInSeconds;
    const window = Math.min(VERTICAL_SPEED_WINDOW, duration);
    if (window <= 0) {
      return { maxClimb: null, maxSink: null };
    }

    let maxClimb = null;
    let maxSink = null;
    let windowStartIndex = startIndex;

    for (let i = startIndex + 1; i <= endIndex; i++) {
      while (flightPoints[i].airtimeInSeconds - flightPoints[windowStartIndex].airtimeInSeconds > window) {
        windowStartIndex++;
      }

      const timeDiff = flightPoints[i].airtimeInSeconds - flightPoints[windowStartIndex].airtimeInSeconds;
      if (timeDiff <= 0) {
        continue;
      }

      const speed = (flightPoints[i].altitude - flightPoints[windowStartIndex].altitude) / timeDiff;
      if (maxClimb === null || speed > maxClimb) {
        maxClimb = speed;
      }
      if (maxSink === null || speed < maxSink) {
        maxSink = speed;
      }
    }

    return { maxClimb, maxSink };
  },

  getCircles(flightPoints) {
    const circles = [];
    if (!flightPoints || flightPoints.length < 2) {
      return circles;
    }

    const trackPoints = this.getCircleTrackPoints(flightPoints);
    let previousBearing = null;
    let startSample = null;
    let cumulativeTurn = 0;
    let turnDirection = 0;
    let oppositeSegments = 0;
    let oppositeStartSample = null;
    let oppositeTurn = 0;

    const resetOppositeTurn = () => {
      oppositeSegments = 0;
      oppositeStartSample = null;
      oppositeTurn = 0;
    };

    for (let i = 1; i < trackPoints.length; i++) {
      const previousPoint = trackPoints[i - 1].point;
      const point = trackPoints[i].point;
      const distance = Distance.getDistance(previousPoint.lat, previousPoint.lng, point.lat, point.lng);
      const timeDiff = point.airtimeInSeconds - previousPoint.airtimeInSeconds;

      if (distance < CIRCLE_MIN_SEGMENT_DISTANCE || timeDiff <= 0) {
        resetOppositeTurn();
        continue;
      }

      const bearing = this.getBearing(previousPoint, point);
      if (previousBearing === null) {
        previousBearing = bearing;
        continue;
      }

      const turn = this.normalizeTurn(bearing - previousBearing);
      previousBearing = bearing;

      if (Math.abs(turn) < CIRCLE_MIN_TURN) {
        resetOppositeTurn();
        continue;
      }

      const turnSign = Math.sign(turn);

      if (turnDirection === 0) {
        startSample = i - 1;
        cumulativeTurn = turn;
        turnDirection = turnSign;
        resetOppositeTurn();
      } else if (turnSign === turnDirection) {
        cumulativeTurn += turn;
        resetOppositeTurn();
      } else {
        if (oppositeSegments === 0) {
          oppositeStartSample = i - 1;
        }
        oppositeSegments++;
        oppositeTurn += Math.abs(turn);

        if (oppositeSegments >= CIRCLE_OPPOSITE_SEGMENTS_MARGIN ||
            oppositeTurn > CIRCLE_OPPOSITE_TURN_MARGIN) {
          startSample = oppositeStartSample;
          cumulativeTurn = turnSign * oppositeTurn;
          turnDirection = turnSign;
          resetOppositeTurn();
        }
      }

      if (Math.abs(cumulativeTurn) >= 360) {
        if (startSample !== null && i - startSample >= CIRCLE_MIN_SEGMENTS) {
          const startIndex = trackPoints[startSample].index;
          const endIndex = trackPoints[i].index;
          const startTime = flightPoints[startIndex].airtimeInSeconds;
          const endTime = flightPoints[endIndex].airtimeInSeconds;
          const duration = endTime - startTime;
          const altitudeChange = flightPoints[endIndex].altitude - flightPoints[startIndex].altitude;
          const climbRate = duration > 0 ? altitudeChange / duration : null;
          const diameter = this.getCircleDiameter(flightPoints, startIndex, endIndex);
          const verticalSpeed = this.getVerticalSpeedRange(flightPoints, startIndex, endIndex);
          circles.push({
            startIndex,
            endIndex,
            startTime,
            endTime,
            duration,
            direction: cumulativeTurn > 0 ? 'right' : 'left',
            altitudeChange,
            climbRate,
            diameter,
            maxClimb: verticalSpeed.maxClimb === null ? null : Math.max(0, verticalSpeed.maxClimb),
            maxSink: verticalSpeed.maxSink === null ? null : Math.min(0, verticalSpeed.maxSink),
            type: this.getCircleType(climbRate)
          });
        }
        startSample = null;
        cumulativeTurn = 0;
        turnDirection = 0;
        resetOppositeTurn();
      }
    }

    return circles;
  },

  findThermalPeakIndex(flightPoints, startIndex) {
    let highestAltitude = flightPoints[startIndex].altitude;
    let highestIndex = startIndex;
    let plateauStartTime = null;
    let descentStartTime = null;
    let shortSinkStartTime = null;

    for (let i = startIndex + 1; i < flightPoints.length; i++) {
      const point = flightPoints[i];

      if (point.altitude > highestAltitude) {
        highestAltitude = point.altitude;
        highestIndex = i;
        plateauStartTime = null;
        descentStartTime = null;
        shortSinkStartTime = null;
        continue;
      }

      const altitudeBelowHighest = highestAltitude - point.altitude;

      // A sink deeper than the allowed short sink ends the thermal immediately.
      if (altitudeBelowHighest >= THERMAL_MAX_SINK) {
        return highestIndex;
      }

      // A short sink is tolerated for a limited time so that small losses inside a
      // thermal do not split it into separate events.
      if (altitudeBelowHighest >= THERMAL_RELEASE_DROP) {
        plateauStartTime = null;
        descentStartTime = null;
        if (shortSinkStartTime === null) {
          shortSinkStartTime = point.airtimeInSeconds;
        } else if (point.airtimeInSeconds - shortSinkStartTime >= THERMAL_SHORT_SINK_DURATION) {
          return highestIndex;
        }
        continue;
      }

      shortSinkStartTime = null;

      if (altitudeBelowHighest > THERMAL_PLATEAU_RANGE) {
        plateauStartTime = null;
        if (descentStartTime === null) {
          descentStartTime = point.airtimeInSeconds;
        } else if (point.airtimeInSeconds - descentStartTime >= THERMAL_PLATEAU_DURATION) {
          return highestIndex;
        }
      } else {
        descentStartTime = null;
        if (plateauStartTime === null) {
          plateauStartTime = point.airtimeInSeconds;
        } else if (point.airtimeInSeconds - plateauStartTime >= THERMAL_PLATEAU_DURATION) {
          return highestIndex;
        }
      }
    }

    return highestIndex;
  },

  getThermalEvents(circles, flightPoints) {
    const thermals = [];
    if (!circles || !circles.length || !flightPoints || !flightPoints.length) {
      return thermals;
    }

    let index = 0;

    while (index < circles.length) {
      if (circles[index].type !== 'thermal') {
        index++;
        continue;
      }

      let runEnd = index + 1;
      while (runEnd < circles.length &&
             circles[runEnd].type === 'thermal' &&
             circles[runEnd].startTime - circles[runEnd - 1].endTime <= THERMAL_MAX_GAP_SECONDS) {
        runEnd++;
      }

      const runLength = runEnd - index;

      if (runLength < MIN_THERMAL_CIRCLES) {
        index = runEnd;
        continue;
      }

      const firstCircle = circles[index];
      const confirmationCircle = circles[index + MIN_THERMAL_CIRCLES - 1];
      const peakIndex = this.findThermalPeakIndex(flightPoints, confirmationCircle.startIndex);
      const gain = flightPoints[peakIndex].altitude - flightPoints[firstCircle.startIndex].altitude;

      if (gain < MIN_THERMAL_GAIN) {
        index = runEnd;
        continue;
      }

      const eventCircles = circles.filter(circle => {
        return circle.startIndex >= firstCircle.startIndex && circle.startIndex <= peakIndex;
      });
      const directions = eventCircles.reduce((result, circle) => {
        result[circle.direction] = true;
        return result;
      }, {});
      const directionKeys = Object.keys(directions);
      const endTime = flightPoints[peakIndex].airtimeInSeconds;
      const duration = endTime - firstCircle.startTime;
      const verticalSpeed = this.getVerticalSpeedRange(flightPoints, firstCircle.startIndex, peakIndex);

      thermals.push({
        startIndex: firstCircle.startIndex,
        endIndex: peakIndex,
        startTime: firstCircle.startTime,
        endTime,
        duration,
        circleCount: eventCircles.length,
        gain,
        climbRate: duration > 0 ? gain / duration : null,
        maxClimb: verticalSpeed.maxClimb === null ? null : Math.max(0, verticalSpeed.maxClimb),
        maxSink: verticalSpeed.maxSink === null ? null : Math.min(0, verticalSpeed.maxSink),
        direction: directionKeys.length === 1 ? directionKeys[0] : 'mixed'
      });

      while (index < circles.length && circles[index].startIndex <= peakIndex) {
        index++;
      }
    }

    return thermals;
  },

  summarizeCircles(circles, thermals) {
    const summary = {
      circleCount: circles.length,
      leftCircleCount: 0,
      rightCircleCount: 0,
      flatCircleCount: 0,
      thermalCircleCount: 0,
      downCircleCount: 0,
      spiralCircleCount: 0,
      thermalEventCount: thermals.length,
      thermalGainAvg: null,
      thermalGainMax: null,
      averageCircleDiameter: null,
      minCircleDiameter: null,
      maxCircleDiameter: null,
      maxThermalClimb: null,
      maxThermalSink: null,
      maxSpiralClimb: null,
      maxSpiralSink: null
    };

    circles.forEach(circle => {
      summary[circle.direction === 'left' ? 'leftCircleCount' : 'rightCircleCount']++;
      summary[`${circle.type}CircleCount`]++;
    });

    if (thermals.length) {
      const totalGain = thermals.reduce((sum, thermal) => sum + thermal.gain, 0);
      summary.thermalGainAvg = totalGain / thermals.length;
      summary.thermalGainMax = Math.max(...thermals.map(thermal => thermal.gain));
    }

    const diameters = circles
      .map(circle => circle.diameter)
      .filter(diameter => diameter !== null && diameter !== undefined);
    if (diameters.length) {
      summary.averageCircleDiameter = diameters.reduce((sum, diameter) => sum + diameter, 0) / diameters.length;
      summary.minCircleDiameter = Math.min(...diameters);
      summary.maxCircleDiameter = Math.max(...diameters);
    }

    const thermalClimbs = thermals
      .map(thermal => thermal.maxClimb)
      .filter(climb => climb !== null && climb !== undefined);
    if (thermalClimbs.length) {
      summary.maxThermalClimb = Math.max(...thermalClimbs);
    }

    const thermalSinks = thermals
      .map(thermal => thermal.maxSink)
      .filter(sink => sink !== null && sink !== undefined);
    if (thermalSinks.length) {
      summary.maxThermalSink = Math.min(...thermalSinks);
    }

    const spiralCircles = circles.filter(circle => circle.type === 'spiral');
    const spiralClimbs = spiralCircles
      .map(circle => circle.maxClimb)
      .filter(climb => climb !== null && climb !== undefined);
    if (spiralClimbs.length) {
      summary.maxSpiralClimb = Math.max(...spiralClimbs);
    }

    const spiralSinks = spiralCircles
      .map(circle => circle.maxSink)
      .filter(sink => sink !== null && sink !== undefined);
    if (spiralSinks.length) {
      summary.maxSpiralSink = Math.min(...spiralSinks);
    }

    return summary;
  },

  getCircleAnalysis(flightPoints, { circles } = {}) {
    const detectedCircles = circles || this.getCircles(flightPoints);
    const thermals = this.getThermalEvents(detectedCircles, flightPoints);

    return {
      circles: detectedCircles,
      thermals,
      summary: this.summarizeCircles(detectedCircles, thermals)
    };
  },

  getCircleMetrics(flightPoints, options) {
    return this.getCircleAnalysis(flightPoints, options).summary;
  },

  /**
   * Detects a sled ride: the flight gained no meaningful altitude after the
   * launch (or, for winch launches, after the tow release).
   * @param {igcRecord[]} flightPoints
   * @param {object} [options]
   * @param {string} [options.launchType] – 'winch' or 'foot'.
   * @return {boolean}
   */
  isSledRide(flightPoints, { launchType = 'foot' } = {}) {
    if (!flightPoints || flightPoints.length < 2) {
      return false;
    }

    const gainStartIndex = launchType === 'winch'
      ? this.findTowReleaseIndex(flightPoints, this.getCircles(flightPoints))
      : 0;

    return this.getAltitudeGain(flightPoints, gainStartIndex) <= SLED_RIDE_MAX_GAIN;
  },


  /**
   * Sums all altitude increases of the flight after the given point.
   * Small altitude variations (GPS noise) are ignored.
   * @param {igcRecord[]} flightPoints
   * @param {number} [startIndex] – Point to start summing altitude gain from.
   * @return {number} – Altitude gain in meters.
   */
  getAltitudeGain(flightPoints, startIndex = 0) {
    if (!flightPoints.length || startIndex >= flightPoints.length) {
      return 0;
    }

    let altitudeGain = 0;
    let lowestAltitude = flightPoints[startIndex].altitude;

    for (let i = startIndex + 1; i < flightPoints.length; i++) {
      const altitude = flightPoints[i].altitude;
      if (altitude < lowestAltitude) {
        lowestAltitude = altitude;
      } else if (altitude - lowestAltitude >= ALTITUDE_GAIN_THRESHOLD) {
        altitudeGain += altitude - lowestAltitude;
        lowestAltitude = altitude;
      }
    }

    return altitudeGain;
  },

  /**
   * Returns the altitude gained during the winch tow (from launch to tow release).
   * @param {igcRecord[]} flightPoints
   * @param {number} [releaseIndex] – Tow release point index.
   * @return {number|null} – Tow climb in meters or null if no tow climb was detected.
   */
  getTowClimb(flightPoints, releaseIndex = this.findTowReleaseIndex(flightPoints)) {
    if (!releaseIndex) {
      return null;
    }

    return flightPoints[releaseIndex].altitude - flightPoints[0].altitude;
  },

  /**
   * Finds the point where the winch tow was released: the highest point of the initial climb,
   * before a drop or a plateau follows. Returns 0 when there is no clear initial tow climb.
   * @param {igcRecord[]} flightPoints
   * @return {number} – Index of the release point or 0.
   */
  findTowReleaseIndex(flightPoints, circles) {
    if (flightPoints.length < 2) {
      return 0;
    }

    const startTime = flightPoints[0].airtimeInSeconds;
    const startAltitude = flightPoints[0].altitude;
    const detectedCircles = circles || this.getCircles(flightPoints);
    let climbStartIndex = -1;

    for (let i = 1; i < flightPoints.length; i++) {
      const time = flightPoints[i].airtimeInSeconds - startTime;
      if (time > TOW_START_MAX_TIME) {
        break;
      }
      if (flightPoints[i].altitude - startAltitude >= TOW_START_MIN_GAIN) {
        climbStartIndex = i;
        break;
      }
    }

    if (climbStartIndex === -1) {
      return 0;
    }

    let highestAltitude = flightPoints[climbStartIndex].altitude;
    let highestIndex = climbStartIndex;
    let plateauStartTime = null;
    let descentStartTime = null;
    let releaseIndex = -1;

    for (let i = climbStartIndex + 1; i < flightPoints.length; i++) {
      const point = flightPoints[i];
      const time = point.airtimeInSeconds - startTime;
      if (time > TOW_RELEASE_MAX_TIME) {
        break;
      }

      if (point.altitude > highestAltitude) {
        highestAltitude = point.altitude;
        highestIndex = i;
        plateauStartTime = null;
        descentStartTime = null;
        continue;
      }

      const altitudeBelowHighest = highestAltitude - point.altitude;

      if (altitudeBelowHighest >= TOW_RELEASE_DROP) {
        releaseIndex = highestIndex;
        break;
      }

      if (altitudeBelowHighest > TOW_PLATEAU_RANGE) {
        plateauStartTime = null;
        if (descentStartTime === null) {
          descentStartTime = point.airtimeInSeconds;
        } else if (point.airtimeInSeconds - descentStartTime >= TOW_PLATEAU_DURATION) {
          releaseIndex = highestIndex;
          break;
        }
      } else {
        descentStartTime = null;
        if (plateauStartTime === null) {
          plateauStartTime = point.airtimeInSeconds;
        } else if (point.airtimeInSeconds - plateauStartTime >= TOW_PLATEAU_DURATION) {
          releaseIndex = highestIndex;
          break;
        }
      }
    }

    const firstCircle = detectedCircles.find(circle => {
      const time = flightPoints[circle.startIndex].airtimeInSeconds - startTime;
      return circle.startIndex >= climbStartIndex && time <= TOW_RELEASE_MAX_TIME;
    });

    if (firstCircle) {
      releaseIndex = (releaseIndex === -1)
        ? firstCircle.startIndex
        : Math.min(releaseIndex, firstCircle.startIndex);
    }

    if (releaseIndex === -1) {
      return 0;
    }

    const towGain = flightPoints[releaseIndex].altitude - startAltitude;
    return (towGain >= TOW_MIN_GAIN) ? releaseIndex : 0;
  },

  /**
   * Extracts FR serial number, pilots name and flight number from igc file (used for saving igc file).
   * @param {string} fileText – IGC file content as text.
   * @return {{
   *   pilotName: string|null,
   *   flightNumber: string|null,
   *   serialNumber: string|null
   * }} – Name of pilot in charge or null if entry is not found.
   */
  findIGCFileAssets(fileText) {
    let pilotName = null;
    let flightNumber = null;
    let serialNumber = null;

    const records = fileText.split('\n');
    for (let i = 0; i < records.length; i++) {
      const record = records[i];
      const isHeaderRecord = (record[0] === 'H') || (record[0] === 'A');
      if (!isHeaderRecord) {
        // header section is finished and it is not worth looking further ...
        break;
      }
      if (record[0] === 'A') {
        serialNumber = record.substring(1, 4);
      }
      if (record.substring(1, 18) === 'FPLTPILOTINCHARGE') {
        pilotName = record.substring(19);
      } else if (record.substring(1, 10) === 'FPLTPILOT') {
        pilotName = record.substring(11);
      }
      if (record.substring(1, 9) === 'FDTEDATE') {
        flightNumber = record.substring(17);
      }
    }
    return {
      pilotName: pilotName && pilotName.trim(),
      flightNumber: flightNumber && flightNumber.trim(),
      serialNumber
    };
  },

  /**
   * IGC files have a special file naming format:
   * https://xp-soaring.github.io/igc_file_format/igc_format_2008.html#link_2.5
   * @param {string} fileText – IGC file content as text.
   * @param {string} flightDate – Date in yyyy-mm-dd format
   * @return {string} – Name of the IGC file close to the standard guidelines
   */
  composeIGCFileName(fileText, flightDate) {
    const { pilotName, flightNumber, serialNumber } = this.findIGCFileAssets(fileText);

    const paddedFlightNumber = (flightNumber || 1).toString().padStart(2, '0');

    let pilotNameShort = null;
    if (pilotName) {
      const nameParts = pilotName.split(' ');
      // if pilot name consist of several words – take 1st char of the first name and 2 chars of the last name
      if (nameParts.length > 1) {
        const firstName = nameParts[0];
        const lastName = nameParts[nameParts.length - 1];
        pilotNameShort = `${firstName.substring(0, 1)}${lastName.substring(0, 2)}`.toUpperCase();
      } else {
        // if only one name (or no spaces), use first 3 letters of this
        pilotNameShort = nameParts[0].substring(0, 3).toUpperCase();
      }
    }

    const fileParts = [flightDate, serialNumber, pilotNameShort, paddedFlightNumber];
    const fileName = fileParts
      .filter(part => Boolean(part))
      .join('-')
      .replace(/[^0-9a-z-]/gi, '');

    return `${fileName}.igc`;
  },

  /**
   * @typedef {Object} DateAndTimeInfo
   * @property {string|null} date – Date in yyyy-mm-dd format.
   * @property {string|null} [time] – Time in HH:MM format.
   * @property {string|null} [tz] – Time Zone as specified in Unicode CLDR project, it's a user-friendly string.
   *
   * Searches for header record "H" with date mnemonic "DTE".
   * Extracts date from the record, adjust date depending on the time zone.
   * @param {array.<string>} records
   * @param {number} flightStartTimeInSec
   * @param {number} lat
   * @param {number} lng
   * @return {Promise<DateAndTimeInfo>} – Date in "YYYY-MM-DD" and time in "HH:MM" format when the flight took place
   * or null if record is not found.
   */
  findFlightDate(records, flightStartTimeInSec, lat, lng) {
    const dateAndTimeInfo = {
      date: null,
      time: null,
      tz: null
    };
    const dateRecord = this.findDateInHeaderRecords(records);

    // If header record with date wasn't found, return empty date and time info.
    if (!dateRecord) {
      return dateAndTimeInfo;
    }

    const DD = dateRecord.substring(0, 2);
    const MM = dateRecord.substring(2, 4);
    const YY = dateRecord.substring(4);

    // If header record with date is corrupt and doesn't contain date, return empty date and time info.
    if (!DD || !MM || !YY || !Number(DD) | !Number(MM)) {
      return dateAndTimeInfo;
    }

    const day = Number(DD);
    const month = Number(MM);
    // Hoping that IGC format will start saving year in 4 digits in 2100
    const year = Number('20' + YY);

    const hours = Math.floor(flightStartTimeInSec / 3600);
    const min = Math.round(flightStartTimeInSec % 60);

    // adapt to date from UTC to timezone
    const utcDate = new Date(Date.UTC(year, month - 1, day, hours, min));

    return this.fetchTimezoneByLatLng(lat, lng, utcDate)
      .then(tz => {
        if (tz) {
          const localDate = new Date(utcDate.toLocaleString('en-US', { timeZone: tz }));
          dateAndTimeInfo.date = Util.dateToString(localDate);
          dateAndTimeInfo.time = Util.timeToString(localDate);
          dateAndTimeInfo.tz = tz;
        } else {
          dateAndTimeInfo.date = this.approximateFlightDate(lng, day, month, year, flightStartTimeInSec);
          dateAndTimeInfo.time = Util.timeToString(utcDate);
        }
        return dateAndTimeInfo;
      });
  },

  /**
   * Finds date string in the provided header records.
   * @param {string[]} records
   * @return {string|null} – String representing a flight date or null if header record wasn't found.
   */
  findDateInHeaderRecords(records) {
    let dateRecord = null;

    for (let i = 0; i < records.length; i++) {
      const record = records[i];
      const isHeaderRecord = (['A', 'C', 'H', 'I'].includes(record[0]));
      if (!isHeaderRecord) {
        // header section is finished and it is not worth looking further ...
        break;
      }
      if (record.substring(2, 5) === 'DTE') {
        if (record.substring(5, 9) === 'DATE') {
          // new spec long format (v2)
          dateRecord = record.substring(10, 16);
        } else {
          // original spec format (v1)
          dateRecord = record.substring(5);
        }
        break;
      }
    }
    return dateRecord;
  },

  /**
   * Very simplified calculation of time offset depending on launch longitude.
   * It doesn't use standard time zones for a specific longitude,
   * and simply divide globe into 24 geographical time zones.
   * This is an approximation approach and can lead to one day errors if a flight starts very late
   * in the evening or very early in the morning in an area which spreads across several geographical time zones.
   * Since standard time zones can differ from geographical time zones no more than 3 hours,
   * flight should star later than 9pm or earlier than 3am for calculation error to appear.
   * Decision was made to consider this error very unlikely to happen and negligible.
   *
   * @param {number} lng
   * @param {number} day – Digits from the Date record representing a day of the flight.
   * @param {number} month – Digits from the Date record representing minutes of the flight start.
   * @param {number} year – Digits from the Date record representing a year of the flight.
   * @param {number} flightStartTimeInSec
   * @return {string} – Date in yyyy-mm-dd format.
   */
  approximateFlightDate(lng, day, month, year, flightStartTimeInSec) {
    const sign = Math.sign(lng) || 1;
    const hoursOffset = sign * Math.floor(Math.abs(lng) * 12 / 180);
    const hours = (flightStartTimeInSec / 3600) + hoursOffset;
    if (hours > 24) {
      day = day + 1;
    }
    if (hours < 0) {
      day = day - 1;
    }

    // Using JS Date object to get a valid date in case day of the month is zero or greater that days in the month.
    return Util.dateToString(new Date(year, month - 1, day));
  },

  /**
   * Fetches time zone id using Google Time Zone API.
   * Time zone ids are defined by Unicode Common Locale Data Repository (CLDR) project
   * @see https://developers.google.com/maps/documentation/timezone/requests-timezone
   *
   * @param {number} lat
   * @param {number} lng
   * @param {Date} flightDate
   * @return {Promise<string | null>}
   */
  fetchTimezoneByLatLng(lat, lng, flightDate) {
    const latLngString = `${lat},${lng}`;
    const timestampInMillisec = flightDate.getTime();
    const timestampInSec = Math.round(timestampInMillisec / 1000);

    return dataService
      .getTimezone(latLngString, timestampInSec)
      .then(response => {
        if (response.status === 'OK' && response.timeZoneId) {
          return response.timeZoneId;
        }
        // eslint-disable-next-line no-console
        console.error('ERROR: Unable to get timezone for ' + lat + '/' + lng + ': ' + JSON.stringify(response));
        return null;
      })
      .catch(err => {
        // eslint-disable-next-line no-console
        console.error('ERROR: Unable to get timezone for ' + lat + '/' + lng + ': ' + JSON.stringify(err));
        return null;
      });
  },

  /**
   * Searches for E record (Event record) which signifies that flight began and all followed records belong to
   * the flight. E record should include STA (Start) mnemonic.
   * @param {Array} records – List of igc file lines.
   * @return {number} – Returns start index, or -1 if igc doesn't have start event in its records.
   */
  findStartIndex(records) {
    return records.findIndex(record => {
      return record.startsWith('E') && record.includes('STA');
    });
  },

  /**
   * Searches for I record (Fixed Extension record), and checks whether it specifies that B records have GPS altitude.
   * @param {Array} records – List of igc file lines.
   * @return {{start: number, end: number}|null} – Returns object with start and end indexes (bytes) for GPS altitude
   * in B record. Or null if B records don't include GPS altitude.
   */
  findGpsAltitudeIndexes(records) {
    const standardGpsAltIndexes = { start: 30, end: 35 };
    const fixedExtensionRecord = records.find(record => record.startsWith('I'));

    // If no I record, assume that B records follow standard format and all have GPS altitude.
    // Potentially GPS altitude can be missing in B records in IGC spec v1,
    // but it will be used only if barometer altitude is not provided,
    // so it's very unlikely that a B record misses both altitude measurements.
    if (!fixedExtensionRecord) {
      return standardGpsAltIndexes;
    }

    // IGC spec v1 had GPS altitude recommended but not mandatory,
    // Check that I record contains GAL (GPS Altitude) mnemonic, and get B record indexes for GPS altitude.
    if (fixedExtensionRecord.includes('GAL')) {
      const indexesString = fixedExtensionRecord.match(/(\d\d\d\d)GAL/)[1];
      return {
        start: Number(indexesString.substr(0, 2)),
        end: Number(indexesString.substr(2, 2)) + 1
      };
    }

    // If no GAL mnemonic, check indexes for the first extension of a B record,
    // if it starts from 36 it means that B records follow recommended format and have GPS altitude.
    if (Number(fixedExtensionRecord.substr(3, 2)) >= standardGpsAltIndexes.end) {
      return standardGpsAltIndexes;
    }

    // If we are here, we are parsing old format IGC with B records which lack GPS altitude.
    return null;
  },

  /**
   * Takes bytes from B record corresponding to flight time (format is hhmmss from the beginning of the day in UTC),
   * and parses it into airtime in seconds.
   * @param {string} BRecord – IGC B record (Fixed record).
   * @param {number|null} [flightStartTimeSeconds] – Flight start time in seconds from the beginning of the day. If not provided,
   * consider B record being the first one.
   * @return {{airtimeInSeconds: number, timeInSeconds: number}} – Returns airtime in seconds from the beginning of
   * the flight, and time in seconds from the beginning of the day.
   */
  getAirtimeFromBRecord(BRecord, flightStartTimeSeconds = null) {
    const hours = Number(BRecord.substr(1, 2));
    const minutes = Number(BRecord.substr(3, 2));
    const seconds = Number(BRecord.substr(5, 2));
    let timeInSeconds = hours * 3600 + minutes * 60 + seconds;
    // Time is in UTC, so potentially it can "overflow" to next day,
    // in this case we add 24 hours the flight timestamp in order to calculate airtime correctly.
    if (flightStartTimeSeconds && timeInSeconds < flightStartTimeSeconds) {
      timeInSeconds += 24 * 3600;
    }
    const airtimeInSeconds = (flightStartTimeSeconds !== null) ? (timeInSeconds - flightStartTimeSeconds) : 0;

    return { airtimeInSeconds, timeInSeconds };
  },

  /**
   * Takes bytes from B record corresponding to latitude and longitude and parses them into decimal coordinates.
   * @param {string} BRecord – IGC B record (Fixed record).
   * @return {{lat: number, lng: number}} – Returns lat and lng in decimal system.
   */
  getDecimalCoordsFromBRecord(BRecord) {
    return {
      lat: this.getDecimalDegreeFromBRecordString(BRecord.substr(7, 8), true),
      lng: this.getDecimalDegreeFromBRecordString(BRecord.substr(15, 9))
    };
  },

  /**
   * Latitude format: ddmmtttD, longitude format: dddmmtttD, where d – degree digits, m – minutes digits,
   * t – represents tenths, hundredths and thousandths of minutes, D – N/S/W/E. E.g. 4914597N, 12153278W
   * @param {string} dmsString – B record partial corresponding to lat or lng in DMS format.
   * @param {Boolean} [isLatitude] – Whether dms string is latitude.
   * @return {number} – lat or lng in decimal degree coordinate system.
   */
  getDecimalDegreeFromBRecordString(dmsString, isLatitude = false) {
    const degreeDigits = isLatitude ? 2 : 3;
    const degree = Number(dmsString.substr(0, degreeDigits));
    const minutes = Number(dmsString.substr(degreeDigits, 2)) + Number(dmsString.substr(degreeDigits + 2, 3)) * 0.001;
    let decimalDegree = degree + minutes / 60;

    const negativeCardinalDirection = isLatitude ? 'S' : 'W';
    if (dmsString.substr(-1) === negativeCardinalDirection) {
      decimalDegree *= -1;
    }

    return decimalDegree;
  },

  /**
   * Checks whether the flight has usable pressure altitude data.
   * All-zero or blank pressure altitude fields mean the data is missing.
   * @param {string[]} fixedRecords – IGC B records.
   * @return {boolean}
   */
  hasPressureAltitudeData(fixedRecords) {
    return fixedRecords.some(record => {
      const field = record.substr(25, 5).trim();
      return field !== '' && Number(field) !== 0;
    });
  },

  /**
   * @param {string} BRecord – IGC B record (Fixed record).
   * @param {{start:number, end:number}|null} gpsAltIndexes – Indexes of GPS altitude in B record
   * @param {boolean} [useGpsAltitude] – Whether GPS altitude is the altitude source for the whole flight.
   * @return {number} – Returns altitude in meters.
   */
  getAltitudeFromBRecord(BRecord, gpsAltIndexes, useGpsAltitude = false) {
    if (useGpsAltitude && gpsAltIndexes) {
      return Number(BRecord.substring(gpsAltIndexes.start, gpsAltIndexes.end));
    }
    return Number(BRecord.substr(25, 5));
  },

  /**
   * Searches for a nearest launch within 1 km radius.
   * @param {number} launchLat
   * @param {number} launchLng
   * @return {{id:number|string, distance: number}|null}
   */
  findNearestSite(launchLat, launchLng) {
    if (!launchLat || !launchLng) {
      return null;
    }

    let nearestSite = null;
    SiteModel
      .getList()
      .filter(({ lat, lng }) => {
        if (!lat || !lng) {
          return false;
        }
        // Take only flights which are within a rectangular area of 0.1 degree latitude or longitude.
        return (Math.abs(lat - launchLat) < 0.1) && (Math.abs(lng - launchLng) < 0.1);
      })
      .forEach(site => {
        const distance = Distance.getDistance(launchLat, launchLng, site.lat, site.lng);
        // Take only sites within 1 km radius.
        if ((distance < 1000) && (!nearestSite || distance < nearestSite.distance)) {
          nearestSite = {
            id: site.id,
            distance
          };
        }
      });

    return nearestSite;
  }
};

export default igcService;
