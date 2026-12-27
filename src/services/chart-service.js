import Altitude from '../utils/altitude';
import dataService from './data-service';
import Distance from '../utils/distance';
import FlightModel from '../models/flight';
import SiteModel from '../models/site';
import Util from '../utils/util';
import {
  NO_GLIDER_SERIES_ID,
  NO_SITE_SERIES_ID,
  aggregateFlightsStats,
  getGliderSeriesId,
  getSiteSeriesId
} from '../utils/stats-aggregation';


const DEFAULT_CHART_COLORS = [
  '#7cb5ec',
  '#434348',
  '#90ed7d',
  '#f7a35c',
  '#8085e9',
  '#f15c80',
  '#e4d354',
  '#2b908f',
  '#f45b5b',
  '#91e8e1'
];


function toStatsNumber(value) {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  const number = Number(value);
  return isNaN(number) ? null : number;
}

function toPilotAltitude(value) {
  const number = toStatsNumber(value);
  return number === null ? null : Altitude.getAltitudeInPilotUnits(number);
}

function toPilotDistance(value) {
  const number = toStatsNumber(value);
  return number === null ? null : Distance.getDistanceInPilotUnits(number);
}

function getFlightHour(time) {
  if (!time) {
    return null;
  }
  const match = /^(\d{1,2})/.exec(String(time));
  if (!match) {
    return null;
  }
  const hour = Number(match[1]);
  return hour >= 0 && hour <= 23 ? hour : null;
}


const chartService = {

  _colors: [
    '#0AB2FF',
    '#6C3D3D',
    '#41A669',
    '#FFA509',
    '#AC67FA',
    '#FA6767',
    '#1D67A8',
    '#F3EE4C',
    '#84F34C',
    '#4C57F3',
    '#D24CF3',
    '#ACACAC',
    '#4CD7F3',
    '#E57A00',
    '#D4F060',
    '#38F2AE',
    '#8D54FF',
    '#FA9393',
    '#4E145C',
    '#6065F0'
  ],

  getColor(index) {
    return this._colors[index % this._colors.length];
  },

  /**
   * Composes chart series options for flight altitude visualisation.
   * @param {array.<{airtimeInSeconds:number, altInPilotUnit:number}>} flightPoints – Flight points from parsed IGC.
   * @return {{color:string, data:array, name:string, type:string}}
   */
  getAltitudeSeries(flightPoints) {
    const altitudePoints = flightPoints.map(point => ({
      x: point.airtimeInSeconds,
      y: point.altInPilotUnit
    }));

    return {
      color: DEFAULT_CHART_COLORS[0],
      data: altitudePoints,
      name: 'Altitude',
      type: 'line'
    };
  },

  /**
   * Composes the terrain profile series drawn under the altitude line.
   * @param {object|null} terrainProfile - Stored flight terrain profile.
   * @param {string} altitudeUnit - Pilot altitude unit (meters or feet).
   * @return {{color:string, data:array, name:string, type:string}|null}
   */
  getTerrainSeries(terrainProfile, altitudeUnit) {
    const samples = terrainProfile && terrainProfile.samples;
    if (!samples || samples.length < 2) {
      return null;
    }

    const data = samples.map(sample => ({
      x: sample.t,
      y: Altitude.getAltitudeInGivenUnits(sample.e, altitudeUnit)
    }));

    return {
      color: '#8d7f72',
      data,
      name: 'Terrain',
      type: 'area',
      fillOpacity: 0.18,
      lineWidth: 1,
      marker: { enabled: false },
      enableMouseTracking: false,
      zIndex: 0
    };
  },

  /**
   * Composes chart series options for flight lift visualisation.
   * @param {array.<{airtimeInSeconds:number, altitude:number}>} flightPoints – Flight points from parsed IGC.
   * @param {string} unit – One of "m/s" or "ft/min" (see Altitude service for the full list)
   * @return {{color:string, data:array, name:string, type:string}}
   */
  getLiftSeries(flightPoints, unit) {
    const liftPoints = flightPoints.map((point, index) => {
      const prevPoint = flightPoints[index - 1] || {};
      const altitudeDiff = (point.altitude - prevPoint.altitude);
      const secDiff = (point.airtimeInSeconds - prevPoint.airtimeInSeconds);
      const lift = (index === 0) ? 0 : (altitudeDiff / secDiff);
      const liftInPilotUnits = (unit === 'm/s') ? lift : Altitude.getVelocityInGivenUnits(lift, unit);

      return {
        x: point.airtimeInSeconds,
        y: liftInPilotUnits
      };
    });

    return {
      color: '#FF0000',
      data: liftPoints,
      name: 'Lift',
      negativeColor: '#0088FF',
      type: 'area'
    };
  },

  /**
   * Composes chart series options for visualisation of how far from the launch each flight point is.
   * @param {array.<{airtimeInSeconds:number, lat:number, lng:number}>} flightPoints – Flight points from parsed IGC.
   * @param {string} unit – One of "km" or "mile" (see Distance service for the full list)
   * @return {{color:string, data:array, name:string, type:string}}
   */
  getDistanceFromLaunchSeries(flightPoints, unit) {
    const firstPoint = flightPoints[0];
    const launchCoords = { lat: firstPoint.lat, lng: firstPoint.lng };

    const distancePoints = flightPoints.map(point => {
      const distance = Distance.getDistance(launchCoords.lat, launchCoords.lng, point.lat, point.lng);
      return {
        x: point.airtimeInSeconds,
        y: Distance.getDistanceInGivenUnits(distance, unit)
      };
    });

    return {
      color: DEFAULT_CHART_COLORS[2],
      data: distancePoints,
      name: 'Distance to launch',
      type: 'line'
    };
  },

  /**
   * Composes chart series options for visualisation of what pilot glide ration to the landing place was
   * at each point of the flight.
   * @param {array.<{airtimeInSeconds:number, altitude:number, lat:number, lng:number}>} flightPoints – Flight points from parsed IGC.
   * @return {{color:string, data:array, name:string, type:string}}
   */
  getGlideRatioSeries(flightPoints) {
    const lastPoint = flightPoints[flightPoints.length - 1];
    const landingCoords = { lat: lastPoint.lat, lng: lastPoint.lng };
    const landingAlt = lastPoint.altitude;

    const glideRatioPoints = flightPoints.map(point => {
      const distance = Distance.getDistance(landingCoords.lat, landingCoords.lng, point.lat, point.lng);
      const altitude = (point.altitude - landingAlt);
      return {
        x: point.airtimeInSeconds,
        y: (altitude > 10) ? distance / altitude : 0
      };
    });

    return {
      color: DEFAULT_CHART_COLORS[3],
      data: glideRatioPoints,
      name: 'Glide Ratio',
      type: 'line'
    };
  },

  /**
   * Aggregates flight stats grouped by site.
   * @param {number|null} [pilotId] - if provided, only flights of this pilot are counted
   * @returns {Object} - { years, bySite } or null/error when there is no flight data
   */
  getFlightStatsForEachSite(pilotId) {
    const flights = FlightModel.getStoreContent();
    if (!flights || flights.error) {
      return flights;
    }
    if (!Object.keys(flights).length) {
      return { years: [], bySite: [] };
    }

    const years = [];
    const siteList = SiteModel.getList();
    const siteStats = {};
    siteList.forEach((site, index) => {
      siteStats[site.id] = {
        siteId: site.id,
        siteName: site.name,
        launchAltitude: site.launchAltitude,
        totalAirtime: 0,
        totalFlightNum: 0,
        siteColor: this.getColor(index),
        yearly: {}
      };
    });

    const bucketHeight = 200; // meters
    function addToMaxAltBuckets(maxAltBuckets, flightBucket, flightId) {
      const existingBucket = maxAltBuckets.find(({ from }) => (from === flightBucket.from));
      if (existingBucket) {
        existingBucket.flightIds.push(flightId);
      } else {
        maxAltBuckets.push(Object.assign({}, flightBucket, { flightIds: [ flightId ] }));
        maxAltBuckets.sort((a, b) => (a.from - b.from));
      }
    }

    Object.values(flights)
      .filter(flight => !!flight.siteId && (!pilotId || flight.pilotId === pilotId))
      .forEach(flight => {
      // Calculate flight max altitude bucket
      const siteAlt = siteStats[flight.siteId].launchAltitude;
      const bucketNumber = (flight.altitude - siteAlt) / bucketHeight;
      const from = (flight.altitude < siteAlt || bucketNumber < 1) ? 0 : Math.floor(bucketNumber) * bucketHeight + siteAlt;
      const to = (flight.altitude < siteAlt) ? (siteAlt + bucketHeight) : Math.ceil(bucketNumber) * bucketHeight + siteAlt;
      const mid = (to - bucketHeight / 2);
      const flightBucket = {
        from: Altitude.getAltitudeInPilotUnits(from),
        to: Altitude.getAltitudeInPilotUnits(to),
        mid: Altitude.getAltitudeInPilotUnits(mid)
      };

      // Total stats.
      siteStats[flight.siteId].totalAirtime += flight.airtime;
      siteStats[flight.siteId].totalFlightNum++;

      // Increment stats for flight year.
      const flightYear = Util.getDateYear(flight.date);
      if (!years.includes(flightYear)) {
        years.push(flightYear);
      }
      if (!siteStats[flight.siteId].yearly[flightYear]) {
        siteStats[flight.siteId].yearly[flightYear] = {
          totalAirtime: 0,
          totalFlightNum: 0,
          maxAltBuckets: [],
          monthly: {}
        };
      }
      siteStats[flight.siteId].yearly[flightYear].totalAirtime += flight.airtime;
      siteStats[flight.siteId].yearly[flightYear].totalFlightNum++;
      addToMaxAltBuckets(siteStats[flight.siteId].yearly[flightYear].maxAltBuckets, flightBucket, flight.id);

      // Increment stats for flight month.
      const flightMonth = Util.getDateMonth(flight.date);
      if (!siteStats[flight.siteId].yearly[flightYear].monthly[flightMonth]) {
        siteStats[flight.siteId].yearly[flightYear].monthly[flightMonth] = {
          totalAirtime: 0,
          totalFlightNum: 0,
          maxAltBuckets: [],
          daily: {}
        };
      }
      siteStats[flight.siteId].yearly[flightYear].monthly[flightMonth].totalAirtime += flight.airtime;
      siteStats[flight.siteId].yearly[flightYear].monthly[flightMonth].totalFlightNum++;
      addToMaxAltBuckets(siteStats[flight.siteId].yearly[flightYear].monthly[flightMonth].maxAltBuckets, flightBucket, flight.id);

      // Increment stats for flight day of the month.
      const flightDayOfMonth = Util.getDateDayOfMonth(flight.date);
      if (!siteStats[flight.siteId].yearly[flightYear].monthly[flightMonth].daily[flightDayOfMonth]) {
        siteStats[flight.siteId].yearly[flightYear].monthly[flightMonth].daily[flightDayOfMonth] = {
          totalAirtime: 0,
          totalFlightNum: 0,
          maxAltBuckets: []
        };
      }

      siteStats[flight.siteId].yearly[flightYear].monthly[flightMonth].daily[flightDayOfMonth].totalAirtime += flight.airtime;
      siteStats[flight.siteId].yearly[flightYear].monthly[flightMonth].daily[flightDayOfMonth].totalFlightNum++;
      addToMaxAltBuckets(siteStats[flight.siteId].yearly[flightYear].monthly[flightMonth].daily[flightDayOfMonth].maxAltBuckets, flightBucket, flight.id);
    });

    return {
      years: years.sort(),
      bySite: Object.values(siteStats)
    };
  },

  /**
   * Aggregates all flight stats in one pass, normalized to pilot units and
   * grouped per time bucket (year/month/day/hour/weekday) and per site, glider
   * and overall series. Filtering and results are cached until the underlying
   * store or options change.
   * @param {object} [options] - { pilotId, siteId, gliderId, fromDateNum, toDateNum }
   * @returns {object|null} - stats data or error object when store has an error
   */
  getStatsData(options = {}) {
    const flightsStore = FlightModel.getStoreContent();
    if (!flightsStore || flightsStore.error) {
      return flightsStore;
    }

    const sourceSites = dataService.getStoreContent('sites');
    const sourceGliders = dataService.getStoreContent('gliders');
    const optionsKey = this._getStatsOptionsKey(options);
    const version = this._getStatsDataVersion(flightsStore, sourceSites, sourceGliders);
    const cache = this._statsDataCache;
    if (cache &&
      cache.version === version &&
      cache.optionsKey === optionsKey &&
      cache.sourceFlights === flightsStore &&
      cache.sourceSites === sourceSites &&
      cache.sourceGliders === sourceGliders) {
      return cache.data;
    }

    const siteRecords = sourceSites && !sourceSites.error ? sourceSites : {};
    const gliderRecords = sourceGliders && !sourceGliders.error ? sourceGliders : {};
    const fromDateNum = toStatsNumber(options.fromDateNum);
    const toDateNum = toStatsNumber(options.toDateNum);
    const flights = [];

    Object.values(flightsStore).forEach(flight => {
      if (!flight || !this._matchesStatsFilters(flight, options)) {
        return;
      }
      const normalized = this._normalizeStatsFlight(flight, siteRecords, gliderRecords);
      if (!normalized) {
        return;
      }
      if (fromDateNum !== null && normalized.dateNum < fromDateNum) {
        return;
      }
      if (toDateNum !== null && normalized.dateNum > toDateNum) {
        return;
      }
      flights.push(normalized);
    });

    const aggregation = aggregateFlightsStats(flights);
    const years = Array.from(new Set(flights.map(flight => flight.year))).sort((a, b) => a - b);

    const sites = this._buildStatsSeries(sourceSites, flights, {
      seriesIdField: 'siteSeriesId',
      rawIdField: 'siteId',
      nameField: 'siteName',
      noId: NO_SITE_SERIES_ID,
      noName: 'No site',
      getId: getSiteSeriesId
    });
    const gliders = this._buildStatsSeries(sourceGliders, flights, {
      seriesIdField: 'gliderSeriesId',
      rawIdField: 'gliderId',
      nameField: 'gliderName',
      noId: NO_GLIDER_SERIES_ID,
      noName: 'No glider',
      getId: getGliderSeriesId
    });

    const data = {
      years,
      sites,
      gliders,
      totals: aggregation.totals,
      buckets: aggregation.buckets,
      flights
    };

    this._statsDataCache = {
      version,
      optionsKey,
      sourceFlights: flightsStore,
      sourceSites,
      sourceGliders,
      data
    };
    return data;
  },

  _getStatsOptionsKey(options) {
    const value = input => (
      input === null || input === undefined || input === '' ? '' : String(input)
    );
    return [
      value(options.pilotId),
      value(options.siteId),
      value(options.gliderId),
      value(options.fromDateNum),
      value(options.toDateNum)
    ].join('|');
  },

  _getStatsDataVersion(flightsStore, sitesRecord, glidersRecord) {
    const keys = Object.keys(flightsStore);
    let latestUpdatedAt = '';
    keys.forEach(key => {
      const updatedAt = flightsStore[key] && flightsStore[key].updatedAt;
      if (updatedAt && updatedAt > latestUpdatedAt) {
        latestUpdatedAt = updatedAt;
      }
    });

    const pilot = (dataService.store && dataService.store.pilot) || {};
    return `${keys.length}:${latestUpdatedAt}` +
      `|pilot:${pilot.altitudeUnit || ''}:${pilot.distanceUnit || ''}` +
      `|sites:${this._getStatsRecordsVersion(sitesRecord)}` +
      `|gliders:${this._getStatsRecordsVersion(glidersRecord)}` +
      `|revision:${dataService.storeRevision || 0}`;
  },

  _getStatsRecordsVersion(records) {
    if (!records || records.error) {
      return 'none';
    }
    const keys = Object.keys(records);
    if (keys.length === 0) {
      return 'empty';
    }
    const signature = keys.map(key => {
      const record = records[key];
      if (!record) {
        return `${key}:missing`;
      }
      const launchAltitude = record.launchAltitude !== undefined ? record.launchAltitude : '';
      return `${key}:${record.updatedAt || ''}:${record.name || ''}:${launchAltitude}`;
    }).join(';');
    return `${keys.length}:${signature}`;
  },

  _matchesStatsFilters(flight, options) {
    if (!this._matchesStatsId(flight.pilotId, options.pilotId, null)) {
      return false;
    }
    if (!this._matchesStatsId(flight.siteId, options.siteId, NO_SITE_SERIES_ID)) {
      return false;
    }
    if (!this._matchesStatsId(flight.gliderId, options.gliderId, NO_GLIDER_SERIES_ID)) {
      return false;
    }
    return true;
  },

  _matchesStatsId(value, filter, emptyId) {
    if (filter === null || filter === undefined || filter === '') {
      return true;
    }
    const isEmpty = value === null || value === undefined || value === '';
    if (emptyId && filter === emptyId) {
      return isEmpty;
    }
    if (isEmpty) {
      return false;
    }
    return String(value) === String(filter);
  },

  _normalizeStatsFlight(flight, siteRecords, gliderRecords) {
    const rawDate = flight.date ? String(flight.date).substring(0, 10) : '';
    const dateParts = rawDate.split('-');
    const year = Number(dateParts[0]);
    const month = Number(dateParts[1]);
    const day = Number(dateParts[2]);
    if (!isFinite(year) || !isFinite(month) || !isFinite(day)) {
      return null;
    }
    const dateNum = year * 10000 + month * 100 + day;

    const hasSiteId = flight.siteId !== null && flight.siteId !== undefined && flight.siteId !== '';
    const siteId = hasSiteId ? flight.siteId : null;
    const siteRecord = hasSiteId ? siteRecords[flight.siteId] : null;
    const siteName = siteRecord && siteRecord.name ? siteRecord.name : null;
    const hasGliderId = flight.gliderId !== null && flight.gliderId !== undefined && flight.gliderId !== '';
    const gliderId = hasGliderId ? flight.gliderId : null;
    const gliderRecord = hasGliderId ? gliderRecords[flight.gliderId] : null;
    const gliderName = gliderRecord && gliderRecord.name ? gliderRecord.name : null;

    const rawMaxAltitude = toStatsNumber(flight.maxAltitude);
    const rawBaseAltitude = toStatsNumber(flight.altitude);
    const maxAltitudeMeters = rawMaxAltitude !== null ? rawMaxAltitude : rawBaseAltitude;
    const maxAltitude = maxAltitudeMeters !== null
      ? Altitude.getAltitudeInPilotUnits(maxAltitudeMeters)
      : null;
    let altitudeAboveLaunch = null;
    if (maxAltitude !== null) {
      const launchMeters = siteRecord ? toStatsNumber(siteRecord.launchAltitude) : 0;
      const launchAltitude = launchMeters !== null
        ? Altitude.getAltitudeInPilotUnits(launchMeters)
        : 0;
      altitudeAboveLaunch = maxAltitude - launchAltitude;
    }

    return {
      id: flight.id,
      date: rawDate,
      dateNum,
      year,
      month,
      day,
      weekday: new Date(year, month - 1, day).getDay(),
      hour: getFlightHour(flight.time),
      siteId,
      siteName,
      siteSeriesId: getSiteSeriesId(siteId),
      gliderId,
      gliderName,
      gliderSeriesId: getGliderSeriesId(gliderId),
      pilotId: flight.pilotId !== undefined ? flight.pilotId : null,
      pilotName: flight.pilotName || null,
      metrics: {
        flightCount: 1,
        airtime: toStatsNumber(flight.airtime),
        maxAltitude,
        altitudeAboveLaunch,
        altitudeGain: toPilotAltitude(flight.altitudeGain),
        xcDistance: toPilotDistance(flight.xcDistance),
        thermalGainAvg: toPilotAltitude(flight.thermalGainAvg),
        thermalGainMax: toPilotAltitude(flight.thermalGainMax),
        towClimb: toPilotAltitude(flight.towClimb),
        towTime: toStatsNumber(flight.towTime),
        circleCount: toStatsNumber(flight.circleCount),
        thermalEventCount: toStatsNumber(flight.thermalEventCount)
      }
    };
  },

  _buildStatsSeries(records, flights, config) {
    const series = [];
    const byId = {};

    const addSeries = (id, rawId, name) => {
      if (!id || byId[id]) {
        return;
      }
      const item = {
        id,
        rawId,
        name: name || (id === config.noId ? config.noName : id),
        color: this.getColor(series.length)
      };
      byId[id] = item;
      series.push(item);
    };

    const recordValues = records && !records.error ? Object.values(records) : [];
    recordValues.forEach(record => {
      if (!record) {
        return;
      }
      addSeries(config.getId(record.id), record.id, record.name);
    });

    flights.forEach(flight => {
      const id = flight[config.seriesIdField];
      if (byId[id]) {
        return;
      }
      addSeries(id, flight[config.rawIdField], flight[config.nameField]);
    });

    return series;
  }
};

export default chartService;
