import Altitude from '../utils/altitude';
import BaseModel from './base-model';
import dataService from '../services/data-service';
import Distance from '../utils/distance';
import GliderModel from './glider';
import SiteModel from './site';
import uiStateService from '../services/ui-state-service';
import Util from '../utils/util';
import { normalizeTags } from '../utils/tags';
import { parseNotes, serializeNotes } from '../utils/flight-notes';


const FLIGHT_VISIBILITIES = ['me', 'groups', 'public'];
const DEFAULT_VISIBILITY_SETTING = 'flightDefaultVisibility';
const DEFAULT_GROUP_IDS_SETTING = 'flightDefaultGroupIds';


function normalizeGroupIds(value) {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .map(groupId => Number(groupId))
    .filter((groupId, index, list) => (
      Number.isInteger(groupId) && groupId > 0 && list.indexOf(groupId) === index
    ));
}


/**
 * Empty/zero dropdown placeholders mean "no site/glider", not id 0.
 * @param {*} value
 * @returns {number|null}
 */
function parseOptionalId(value) {
  if (Util.isEmptyString(value) || Number(value) === 0) {
    return null;
  }
  return parseInt(value);
}


let FlightModel = {
  keys: {
    single: 'flight',
    plural: 'flights'
  },

  formValidationConfig: {
    date: {
      isRequired: true,
      method: 'date',
      rules: {
        field: 'Date'
      }
    },
    time: {
      method: 'time',
      rules: {
        defaultVal: null,
        field: 'Time'
      }
    },
    altitude: {
      method: 'number',
      rules: {
        min: 0,
        round: true,
        defaultVal: 0,
        field: 'Altitude'
      }
    },
    hours: {
      method: 'number',
      rules: {
        min: 0,
        round: true,
        defaultVal: 0,
        field: 'Airtime'
      }
    },
    minutes: {
      method: 'number',
      rules: {
        min: 0,
        round: true,
        defaultVal: 0,
        field: 'Airtime'
      }
    },
    remarks: {
      method: 'text',
      rules: {
        defaultVal: '',
        maxLength: 10000,
        field: 'Remarks'
      }
    },
    tags: {
      method: 'tags',
      rules: {
        field: 'Tags'
      }
    }
  },

  /**
   * Prepare data to show to user
   * @returns {array|null|object} - array of flights
   * null - if no data in front end
   * error object - if data wasn't loaded due to error
   */
  getListOutput() {
    const storeContent = this.getStoreContent();
    if (!storeContent || storeContent.error) {
      return storeContent;
    }

    return Object.values(storeContent).map(flight => {
      const maxAltitudeOrLaunch = flight.maxAltitude !== null && flight.maxAltitude !== undefined
        ? flight.maxAltitude
        : flight.altitude;

      return {
        id: flight.id,
        date: flight.date.substring(0, 10),
        time: flight.time ? flight.time.substring(0, 5) : '',
        siteName: flight.siteId ? SiteModel.getSiteName(flight.siteId) : null,
        gliderName: flight.gliderId ? GliderModel.getGliderName(flight.gliderId) : null,
        altitude: Altitude.getAltitudeInPilotUnits(maxAltitudeOrLaunch),
        maxAltitude: flight.maxAltitude !== null && flight.maxAltitude !== undefined ? Altitude.getAltitudeInPilotUnits(flight.maxAltitude) : null,
        minAltitude: flight.minAltitude !== null && flight.minAltitude !== undefined ? Altitude.getAltitudeInPilotUnits(flight.minAltitude) : null,
        altitudeAboveLaunch: this.getAltitudeAboveLaunch(flight.siteId, maxAltitudeOrLaunch),
        altitudeAboveGround: (flight.altitudeAboveGround !== null && flight.altitudeAboveGround !== undefined) ? Altitude.getAltitudeInPilotUnits(flight.altitudeAboveGround) : null,
        airtime: flight.airtime,
        xcDistance: (flight.xcDistance !== null && flight.xcDistance !== undefined) ? Distance.getDistanceInPilotUnits(flight.xcDistance) : null,
        xcCategory: flight.xcCategory || null,
        xcScoreXcontest: (flight.xcScoreXcontest !== null && flight.xcScoreXcontest !== undefined) ? flight.xcScoreXcontest : null,
        xcScoreDhvxc: (flight.xcScoreDhvxc !== null && flight.xcScoreDhvxc !== undefined) ? flight.xcScoreDhvxc : null,
        xcScoreOlcphg: (flight.xcScoreOlcphg !== null && flight.xcScoreOlcphg !== undefined) ? flight.xcScoreOlcphg : null,
        xcScoreFfvl: (flight.xcScoreFfvl !== null && flight.xcScoreFfvl !== undefined) ? flight.xcScoreFfvl : null,
        groundDistance: (flight.groundDistance !== null && flight.groundDistance !== undefined) ? Distance.getDistanceInPilotUnits(flight.groundDistance) : null,
        averageGroundSpeed: (flight.averageGroundSpeed !== null && flight.averageGroundSpeed !== undefined) ? Distance.getSpeedInPilotUnits(flight.averageGroundSpeed) : null,
        altitudeGain: (flight.altitudeGain !== null && flight.altitudeGain !== undefined) ? Altitude.getAltitudeInPilotUnits(flight.altitudeGain) : null,
        towClimb: (flight.towClimb !== null && flight.towClimb !== undefined) ? Altitude.getAltitudeInPilotUnits(flight.towClimb) : null,
        towTime: (flight.towTime !== null && flight.towTime !== undefined) ? flight.towTime : null,
        circleCount: (flight.circleCount !== null && flight.circleCount !== undefined) ? flight.circleCount : null,
        leftCircleCount: (flight.leftCircleCount !== null && flight.leftCircleCount !== undefined) ? flight.leftCircleCount : null,
        rightCircleCount: (flight.rightCircleCount !== null && flight.rightCircleCount !== undefined) ? flight.rightCircleCount : null,
        flatCircleCount: (flight.flatCircleCount !== null && flight.flatCircleCount !== undefined) ? flight.flatCircleCount : null,
        thermalCircleCount: (flight.thermalCircleCount !== null && flight.thermalCircleCount !== undefined) ? flight.thermalCircleCount : null,
        downCircleCount: (flight.downCircleCount !== null && flight.downCircleCount !== undefined) ? flight.downCircleCount : null,
        spiralCircleCount: (flight.spiralCircleCount !== null && flight.spiralCircleCount !== undefined) ? flight.spiralCircleCount : null,
        thermalEventCount: (flight.thermalEventCount !== null && flight.thermalEventCount !== undefined) ? flight.thermalEventCount : null,
        thermalGainAvg: (flight.thermalGainAvg !== null && flight.thermalGainAvg !== undefined) ? Altitude.getAltitudeInPilotUnits(flight.thermalGainAvg) : null,
        thermalGainMax: (flight.thermalGainMax !== null && flight.thermalGainMax !== undefined) ? Altitude.getAltitudeInPilotUnits(flight.thermalGainMax) : null,
        pilotName: flight.pilotName,
        visibility: flight.visibility || 'me',
        groupIds: flight.groupIds || [],
        tags: normalizeTags(flight.tags),
        mediaCount: flight.mediaCount || 0,
        mediaSize: flight.mediaSize || 0,
        mediaCaptions: flight.mediaCaptions || '',
        mediaCaptionsList: flight.mediaCaptionsList || [],
        noteCount: flight.noteCount || 0,
        noteTitles: flight.noteTitles || '',
        notesText: flight.notesText || '',
        noteTitlesList: flight.noteTitlesList || [],
        noteTextsList: flight.noteTextsList || [],
        createdAt: flight.createdAt
      };
    });
  },

  /**
   * Converts raw shared-flight summaries from the server to the same row shape
   * used by the own-flight list.
   * @param {Array<object>} flights
   * @returns {Array<object>}
   */
  getSharedListOutput(flights) {
    return (flights || []).map(flight => {
      const maxAltitudeOrLaunch = flight.maxAltitude !== null && flight.maxAltitude !== undefined
        ? flight.maxAltitude
        : flight.altitude;
      const rawMaxAltitude = parseFloat(maxAltitudeOrLaunch);
      const site = flight.site || null;
      let altitudeAboveLaunch = NaN;
      if (isFinite(rawMaxAltitude) && rawMaxAltitude > 0) {
        const altitude = Altitude.getAltitudeInPilotUnits(rawMaxAltitude);
        const launchAltitude = site && site.launchAltitude !== null && site.launchAltitude !== undefined
          ? Altitude.getAltitudeInPilotUnits(site.launchAltitude)
          : 0;
        const aboveLaunch = altitude - launchAltitude;
        if (aboveLaunch >= 0) {
          altitudeAboveLaunch = aboveLaunch;
        }
      }

      return {
        id: flight.id,
        date: flight.date.substring(0, 10),
        time: flight.time ? flight.time.substring(0, 5) : '',
        siteId: flight.siteId,
        siteName: flight.siteName || (site && site.name) || null,
        gliderName: flight.gliderName || null,
        altitude: Altitude.getAltitudeInPilotUnits(maxAltitudeOrLaunch),
        maxAltitude: flight.maxAltitude !== null && flight.maxAltitude !== undefined ? Altitude.getAltitudeInPilotUnits(flight.maxAltitude) : null,
        minAltitude: flight.minAltitude !== null && flight.minAltitude !== undefined ? Altitude.getAltitudeInPilotUnits(flight.minAltitude) : null,
        altitudeAboveLaunch,
        altitudeAboveGround: (flight.altitudeAboveGround !== null && flight.altitudeAboveGround !== undefined) ? Altitude.getAltitudeInPilotUnits(flight.altitudeAboveGround) : null,
        airtime: flight.airtime,
        xcDistance: (flight.xcDistance !== null && flight.xcDistance !== undefined) ? Distance.getDistanceInPilotUnits(flight.xcDistance) : null,
        xcCategory: flight.xcCategory || null,
        xcScoreXcontest: (flight.xcScoreXcontest !== null && flight.xcScoreXcontest !== undefined) ? flight.xcScoreXcontest : null,
        xcScoreDhvxc: (flight.xcScoreDhvxc !== null && flight.xcScoreDhvxc !== undefined) ? flight.xcScoreDhvxc : null,
        xcScoreOlcphg: (flight.xcScoreOlcphg !== null && flight.xcScoreOlcphg !== undefined) ? flight.xcScoreOlcphg : null,
        xcScoreFfvl: (flight.xcScoreFfvl !== null && flight.xcScoreFfvl !== undefined) ? flight.xcScoreFfvl : null,
        groundDistance: (flight.groundDistance !== null && flight.groundDistance !== undefined) ? Distance.getDistanceInPilotUnits(flight.groundDistance) : null,
        averageGroundSpeed: (flight.averageGroundSpeed !== null && flight.averageGroundSpeed !== undefined) ? Distance.getSpeedInPilotUnits(flight.averageGroundSpeed) : null,
        altitudeGain: (flight.altitudeGain !== null && flight.altitudeGain !== undefined) ? Altitude.getAltitudeInPilotUnits(flight.altitudeGain) : null,
        towClimb: (flight.towClimb !== null && flight.towClimb !== undefined) ? Altitude.getAltitudeInPilotUnits(flight.towClimb) : null,
        towTime: (flight.towTime !== null && flight.towTime !== undefined) ? flight.towTime : null,
        circleCount: (flight.circleCount !== null && flight.circleCount !== undefined) ? flight.circleCount : null,
        leftCircleCount: (flight.leftCircleCount !== null && flight.leftCircleCount !== undefined) ? flight.leftCircleCount : null,
        rightCircleCount: (flight.rightCircleCount !== null && flight.rightCircleCount !== undefined) ? flight.rightCircleCount : null,
        flatCircleCount: (flight.flatCircleCount !== null && flight.flatCircleCount !== undefined) ? flight.flatCircleCount : null,
        thermalCircleCount: (flight.thermalCircleCount !== null && flight.thermalCircleCount !== undefined) ? flight.thermalCircleCount : null,
        downCircleCount: (flight.downCircleCount !== null && flight.downCircleCount !== undefined) ? flight.downCircleCount : null,
        spiralCircleCount: (flight.spiralCircleCount !== null && flight.spiralCircleCount !== undefined) ? flight.spiralCircleCount : null,
        thermalEventCount: (flight.thermalEventCount !== null && flight.thermalEventCount !== undefined) ? flight.thermalEventCount : null,
        thermalGainAvg: (flight.thermalGainAvg !== null && flight.thermalGainAvg !== undefined) ? Altitude.getAltitudeInPilotUnits(flight.thermalGainAvg) : null,
        thermalGainMax: (flight.thermalGainMax !== null && flight.thermalGainMax !== undefined) ? Altitude.getAltitudeInPilotUnits(flight.thermalGainMax) : null,
        pilotId: flight.pilotId,
        pilotName: flight.pilotName || null,
        visibility: flight.visibility || 'me',
        groupIds: flight.groupIds || [],
        tags: normalizeTags(flight.tags),
        mediaCount: flight.mediaCount || 0,
        mediaSize: flight.mediaSize || 0,
        mediaCaptions: flight.mediaCaptions || '',
        mediaCaptionsList: flight.mediaCaptionsList || [],
        noteCount: flight.noteCount || 0,
        noteTitles: flight.noteTitles || '',
        notesText: flight.notesText || '',
        noteTitlesList: flight.noteTitlesList || [],
        noteTextsList: flight.noteTextsList || [],
        createdAt: flight.createdAt
      };
    });
  },

  /**
   * Converts a raw shared-flight record to the flight detail shape used by
   * FlightView.
   * @param {object} flight
   * @returns {object}
   */
  getSharedItemOutput(flight) {
    const row = this.getSharedListOutput([ flight ])[0];
    if (!row) {
      return null;
    }
    const site = flight.site || null;
    return Object.assign({}, row, {
      flightNum: 1,
      flightNumYear: 1,
      flightNumDay: 1,
      numOfFlightsThatDay: 1,
      siteId: flight.siteId,
      site,
      launchType: site && site.launchType ? site.launchType : 'foot',
      gliderId: null,
      remarks: flight.remarks || '',
      notes: flight.notes === undefined ? undefined : parseNotes(flight.notes),
      igc: flight.igc,
      igcFileName: flight.igcFileName,
      terrainProfile: flight.terrainProfile || null,
      terrainRefinementProgress: flight.terrainRefinementProgress !== undefined
        ? flight.terrainRefinementProgress
        : null,
      pilotName: flight.pilotName || null,
      pilotId: flight.pilotId,
      visibility: flight.visibility || 'me',
      groupIds: flight.groupIds || []
    });
  },

  /**
   * Prepare data to show to user
   * @param {string|number} flightId
   * @returns {object|null} - flight
   * null - if no data in front end
   * error object - if data wasn't loaded due to error
   * or there is no flight with such id
   */
  getItemOutput(flightId) {
    let flight = this.getStoreContent(flightId);
    let isShared = false;
    if (!flight || flight.error) {
      const ownFlights = dataService.getStoreContent('flights');
      const sharedFlights = dataService.getStoreContent('sharedFlights');
      if (ownFlights && !ownFlights[flightId] &&
        sharedFlights && sharedFlights[flightId]
      ) {
        flight = sharedFlights[flightId];
        isShared = true;
      }
    }
    if (!flight || flight.error) {
      return flight;
    }

    // Igc/igcFileName are stripped from the list load, fetch the full record on demand
    if (flight.igc === undefined && !flight._igcLoadFailed) {
      dataService.fetchFlightDetails(flightId);
    }

    if (isShared) {
      return this.getSharedItemOutput(flight);
    }

    const flightNumbers = this.getFlightNumbers(flight);

    return {
      id: flight.id,
      date: flight.date.substring(0, 10),
      time: flight.time ? flight.time.substring(0, 5) : '',
      flightNum: flightNumbers.flightNum,
      flightNumYear: flightNumbers.flightNumYear,
      flightNumDay: flightNumbers.flightNumDay,
      numOfFlightsThatDay: flightNumbers.numOfFlightsThatDay,
      siteId: flight.siteId,
      siteName: flight.siteId ? SiteModel.getSiteName(flight.siteId) : null,
      launchType: flight.siteId ? SiteModel.getLaunchType(flight.siteId) : 'foot',
      gliderName: flight.gliderId ? GliderModel.getGliderName(flight.gliderId) : null,
      gliderId: flight.gliderId || null,
      altitude: Altitude.getAltitudeInPilotUnits(flight.maxAltitude !== null && flight.maxAltitude !== undefined ? flight.maxAltitude : flight.altitude),
      maxAltitude: flight.maxAltitude !== null && flight.maxAltitude !== undefined ? Altitude.getAltitudeInPilotUnits(flight.maxAltitude) : null,
      minAltitude: flight.minAltitude !== null && flight.minAltitude !== undefined ? Altitude.getAltitudeInPilotUnits(flight.minAltitude) : null,
      altitudeAboveLaunch: this.getAltitudeAboveLaunch(flight.siteId, flight.maxAltitude !== null && flight.maxAltitude !== undefined ? flight.maxAltitude : flight.altitude),
      altitudeAboveGround: (flight.altitudeAboveGround !== null && flight.altitudeAboveGround !== undefined) ? Altitude.getAltitudeInPilotUnits(flight.altitudeAboveGround) : null,
      airtime: flight.airtime,
      xcDistance: (flight.xcDistance !== null && flight.xcDistance !== undefined) ? Distance.getDistanceInPilotUnits(flight.xcDistance) : null,
      xcCategory: flight.xcCategory || null,
      xcScoreXcontest: (flight.xcScoreXcontest !== null && flight.xcScoreXcontest !== undefined) ? flight.xcScoreXcontest : null,
      xcScoreDhvxc: (flight.xcScoreDhvxc !== null && flight.xcScoreDhvxc !== undefined) ? flight.xcScoreDhvxc : null,
      xcScoreOlcphg: (flight.xcScoreOlcphg !== null && flight.xcScoreOlcphg !== undefined) ? flight.xcScoreOlcphg : null,
      xcScoreFfvl: (flight.xcScoreFfvl !== null && flight.xcScoreFfvl !== undefined) ? flight.xcScoreFfvl : null,
      groundDistance: (flight.groundDistance !== null && flight.groundDistance !== undefined) ? Distance.getDistanceInPilotUnits(flight.groundDistance) : null,
      averageGroundSpeed: (flight.averageGroundSpeed !== null && flight.averageGroundSpeed !== undefined) ? Distance.getSpeedInPilotUnits(flight.averageGroundSpeed) : null,
      altitudeGain: (flight.altitudeGain !== null && flight.altitudeGain !== undefined) ? Altitude.getAltitudeInPilotUnits(flight.altitudeGain) : null,
      towClimb: (flight.towClimb !== null && flight.towClimb !== undefined) ? Altitude.getAltitudeInPilotUnits(flight.towClimb) : null,
      towTime: (flight.towTime !== null && flight.towTime !== undefined) ? flight.towTime : null,
      circleCount: (flight.circleCount !== null && flight.circleCount !== undefined) ? flight.circleCount : null,
      leftCircleCount: (flight.leftCircleCount !== null && flight.leftCircleCount !== undefined) ? flight.leftCircleCount : null,
      rightCircleCount: (flight.rightCircleCount !== null && flight.rightCircleCount !== undefined) ? flight.rightCircleCount : null,
      flatCircleCount: (flight.flatCircleCount !== null && flight.flatCircleCount !== undefined) ? flight.flatCircleCount : null,
      thermalCircleCount: (flight.thermalCircleCount !== null && flight.thermalCircleCount !== undefined) ? flight.thermalCircleCount : null,
      downCircleCount: (flight.downCircleCount !== null && flight.downCircleCount !== undefined) ? flight.downCircleCount : null,
      spiralCircleCount: (flight.spiralCircleCount !== null && flight.spiralCircleCount !== undefined) ? flight.spiralCircleCount : null,
      thermalEventCount: (flight.thermalEventCount !== null && flight.thermalEventCount !== undefined) ? flight.thermalEventCount : null,
      thermalGainAvg: (flight.thermalGainAvg !== null && flight.thermalGainAvg !== undefined) ? Altitude.getAltitudeInPilotUnits(flight.thermalGainAvg) : null,
      thermalGainMax: (flight.thermalGainMax !== null && flight.thermalGainMax !== undefined) ? Altitude.getAltitudeInPilotUnits(flight.thermalGainMax) : null,
      remarks: flight.remarks,
      notes: flight.notes === undefined ? undefined : parseNotes(flight.notes),
      tags: normalizeTags(flight.tags),
      igc: flight.igc,
      igcFileName: flight.igcFileName,
      terrainProfile: flight.terrainProfile || null,
      terrainRefinementProgress: flight.terrainRefinementProgress !== undefined
        ? flight.terrainRefinementProgress
        : null,
      pilotName: flight.pilotName,
      pilotId: flight.pilotId,
      visibility: flight.visibility || 'me',
      groupIds: flight.groupIds || []
    };
  },

  /**
   * Prepare data to show to user
   * @param {number} flightId
   * @returns {object|null} - flight
   * null - if no data in front end
   * error object - if data wasn't loaded due to error
   * or there is no flight with such id
   */
  getEditOutput(flightId) {
    if (!flightId) {
      return this.getNewItemOutput();
    }

    const flight = this.getStoreContent(flightId);
    if (!flight || flight.error) {
      return flight;
    }

    // Igc/igcFileName are stripped from the list load, fetch the full record on demand
    if (flight.igc === undefined && !flight._igcLoadFailed) {
      dataService.fetchFlightDetails(flightId);
    }

    // If altitude or hours or minutes is 0 show empty string to user
    // So user won't need to erase 0 before entering other value
    const maxAlt = flight.maxAltitude !== null && flight.maxAltitude !== undefined ? flight.maxAltitude : flight.altitude;
    const altitude = maxAlt ? Altitude.getAltitudeInPilotUnits(maxAlt) : '';
    const hoursMinutes = Util.getHoursMinutes(flight.airtime);

    return {
      id: flight.id,
      date: flight.date.substring(0, 10),
      time: flight.time ? flight.time.substring(0, 5) : '',
      siteId: (flight.siteId === null) ? null : flight.siteId.toString(),
      altitude: altitude.toString(),
      altitudeUnit: Altitude.getUserAltitudeUnit(),
      gliderId: (flight.gliderId === null) ? null : flight.gliderId.toString(),
      hours: hoursMinutes.hours ? hoursMinutes.hours.toString() : '',
      minutes: hoursMinutes.minutes ? hoursMinutes.minutes.toString() : '',
      remarks: flight.remarks,
      notes: flight.notes === undefined ? undefined : parseNotes(flight.notes),
      tags: normalizeTags(flight.tags),
      igc: flight.igc,
      igcFileName: flight.igcFileName,
      terrainProfile: flight.terrainProfile || null,
      maxAltitude: flight.maxAltitude !== null && flight.maxAltitude !== undefined ? Altitude.getAltitudeInPilotUnits(flight.maxAltitude) : null,
      minAltitude: flight.minAltitude !== null && flight.minAltitude !== undefined ? Altitude.getAltitudeInPilotUnits(flight.minAltitude) : null,
      visibility: flight.visibility || 'me',
      groupIds: flight.groupIds || []
    };
  },

  /**
   * Prepare data to show to user
   * @returns {object|null} - flight
   * null - if no data in front end
   * error object - if data wasn't loaded due to error
   */
  getNewItemOutput() {
    const storeContent = this.getStoreContent();
    if (!storeContent || storeContent.error) {
      return storeContent;
    }

    const pilotId = dataService.store.pilot && dataService.store.pilot.id;
    let lastFlight = this.getLastFlight(pilotId);
    if (lastFlight === null) {
      // Take default flight properties
      lastFlight = {
        siteId: SiteModel.getLastAddedId(), // null if no data has been added yet
        gliderId: GliderModel.getLastAddedId() // null if no data has been added yet
      };
    }

    const storedVisibility = uiStateService.getSetting(DEFAULT_VISIBILITY_SETTING, 'me');
    const visibility = FLIGHT_VISIBILITIES.indexOf(storedVisibility) !== -1
      ? storedVisibility
      : 'me';
    const groupIds = normalizeGroupIds(uiStateService.getSetting(DEFAULT_GROUP_IDS_SETTING, []));

    return {
      date: Util.today(),
      time: '',
      // null if no sites yet otherwise last added site id
      siteId: (lastFlight.siteId === null) ? null : lastFlight.siteId.toString(),
      altitude: '',
      altitudeUnit: Altitude.getUserAltitudeUnit(),
      // null if no sites yet otherwise last added glider id
      gliderId: (lastFlight.gliderId === null) ? null : lastFlight.gliderId.toString(),
      hours: '',
      minutes: '',
      remarks: '',
      notes: { version: 1, sections: [] },
      tags: [],
      visibility,
      groupIds,
      igc: null,
      igcFileName: null
    };
  },

  /**
   * Remembers the selected visibility for new flights.
   * @param {string} value
   */
  rememberVisibility(value) {
    const visibility = FLIGHT_VISIBILITIES.indexOf(value) !== -1 ? value : 'me';
    uiStateService.setSetting(DEFAULT_VISIBILITY_SETTING, visibility);
  },

  /**
   * Remembers the selected groups for new flights.
   * @param {Array<number|string>} groupIds
   */
  rememberGroupIds(groupIds) {
    const normalized = normalizeGroupIds(groupIds);
    uiStateService.setSetting(DEFAULT_GROUP_IDS_SETTING, normalized);
  },

  /**
   * Fills empty fields with their defaults
   * takes only fields that should be send to the server
   * modifies some values how they should be stored in DB
   * @param {object} newFlight
   * @returns {object} - flight ready to send to the server
   */
  getDataForServer(newFlight) {
    // Set default values to empty fields
    newFlight = this.setDefaultValues(newFlight);

    // Create a flight only with fields which will be sent to the server
    const flight = {
      id: newFlight.id,
      date: newFlight.date,
      time: newFlight.time,
      siteId: parseOptionalId(newFlight.siteId),
      gliderId: parseOptionalId(newFlight.gliderId),
      airtime: parseInt(newFlight.hours) * 60 + parseInt(newFlight.minutes),
      remarks: newFlight.remarks,
      tags: normalizeTags(newFlight.tags),
      igc: newFlight.igc,
      igcFileName: newFlight.igcFileName
    };

    if (newFlight.visibility !== undefined) {
      flight.visibility = newFlight.visibility;
    }
    if (newFlight.groupIds !== undefined) {
      flight.groupIds = Array.isArray(newFlight.groupIds)
        ? newFlight.groupIds
          .map(groupId => parseInt(groupId))
          .filter(groupId => Number.isInteger(groupId) && groupId > 0)
        : [];
    }

    // Keep notes untouched when the flight details haven't finished loading.
    if (newFlight.notes !== undefined) {
      flight.notes = serializeNotes(newFlight.notes);
    }

    const currentAltitude = (newFlight.id !== undefined) ? this.getStoreContent(newFlight.id).altitude : 0;
    const nextAltitude = parseInt(newFlight.altitude);
    const nextAltitudeUnit = newFlight.altitudeUnit;
    flight.altitude = Altitude.getAltitudeInMeters(nextAltitude, currentAltitude, nextAltitudeUnit);

    // Include maxAltitude and minAltitude if provided (from IGC parsing)
    if (newFlight.maxAltitude !== undefined && newFlight.maxAltitude !== null) {
      flight.maxAltitude = parseFloat(newFlight.maxAltitude);
    }
    if (newFlight.minAltitude !== undefined && newFlight.minAltitude !== null) {
      flight.minAltitude = parseFloat(newFlight.minAltitude);
    }

    return flight;
  },

  /**
   * Saves only the in-flight notes of a flight, leaving all other fields as
   * they are. Used from the flight view when adding a note from a track point.
   * @param {string|number} flightId
   * @param {object} notes
   * @returns {Promise}
   */
  saveNotes(flightId, notes) {
    return dataService.saveData({
      id: flightId,
      notes: serializeNotes(notes)
    }, this.keys.single);
  },

  /**
   * Searches for a flight with the latest date
   * if several flights were on the same date the latest will be the one which was created the last
   * @returns {object|null} - last flight or null if no flights yet
   */
  getLastFlight(pilotId) {
    let lastFlight = null;

    Object.values(this.getStoreContent() || {}).forEach(flight => {
      if (pilotId && flight.pilotId !== pilotId) {
        return;
      }

      if (lastFlight === null ||
        flight.date > lastFlight.date ||
        (flight.date.substring(0, 10) === lastFlight.date.substring(0, 10) &&
          flight.createdAt > lastFlight.createdAt)
      ) {
        lastFlight = flight;
      }
    });

    return lastFlight;
  },

  /**
   * Finds target flight number out of all flights, out of flights that year, out of flights that day
   * @param {Object} targetFlight
   * @returns {{
   *      flightNum: number,
   *      flightNumYear: number,
   *      flightNumDay: number,
   *      numOfFlightsThatDay: number
   *  }} - flight number, flight number for that year, flight number for that day, number of flights that day
   */
  getFlightNumbers(targetFlight) {
    const flightNumbers = {
      flightNum: 1,
      flightNumYear: 1,
      flightNumDay: 1,
      numOfFlightsThatDay: 1
    };

    Object.values(this.getStoreContent() || {}).forEach(flight => {
      // Only count flights from the same pilot
      if (flight.pilotId !== targetFlight.pilotId) {
        return;
      }

      // Don't increment anything if it's our target flight or it was performed after our target flight
      if (flight.id === targetFlight.id ||
        flight.date.substring(0, 10) > targetFlight.date.substring(0, 10)
      ) {
        return;
      }

      if (flight.date.substring(0, 10) === targetFlight.date.substring(0, 10)) {
        flightNumbers.numOfFlightsThatDay++;

        // If two flights took place on the same date,
        // increment counters only if it's time is earlier.
        // If some records don't have time, imply that they took place after those with time.
        const bothHaveTime = flight.time && targetFlight.time;
        const bothDontHaveTime = !flight.time && !targetFlight.time;
        if (
          (bothHaveTime && flight.time < targetFlight.time) ||
          (flight.time && !targetFlight.time) ||
          (bothDontHaveTime && flight.createdAt < targetFlight.createdAt)
        ) {
          flightNumbers.flightNum++;
          flightNumbers.flightNumYear++;
          flightNumbers.flightNumDay++;
        }
        return;
      }

      if (flight.date.substring(0, 4) === targetFlight.date.substring(0, 4)) {
        flightNumbers.flightNumYear++;
      }

      flightNumbers.flightNum++;
    });

    return flightNumbers;
  },

  /**
   * @param {number|null} siteId
   * @param {number} flightAltitude in meters
   * @returns {number} altitude above launch in pilot's altitude units
   */
  getAltitudeAboveLaunch: function(siteId, flightAltitude) {
    const rawAltitude = parseFloat(flightAltitude);
    if (!isFinite(rawAltitude) || rawAltitude <= 0) {
      return NaN;
    }
    const siteAltitude = siteId ? SiteModel.getLaunchAltitude(siteId) : 0;
    const altitude = Altitude.getAltitudeInPilotUnits(rawAltitude);
    const aboveLaunch = altitude - siteAltitude;
    if (aboveLaunch < 0) {
      return NaN;
    }
    return aboveLaunch;
  },


  /**
   * @returns {number|null} - days passed since the last flight
   */
  getDaysSinceLastFlight(pilotId) {
    const lastFlight = this.getLastFlight(pilotId);

    if (lastFlight === null) {
      return null;
    }

    const millisecondsSince = Date.now() - Date.parse(lastFlight.date);
    return Math.floor(millisecondsSince / (24 * 60 * 60 * 1000));
  },

  getPilotId() {
    return dataService.store.pilot && dataService.store.pilot.id;
  },

  getFlightsByPilot(pilotId) {
    const currentPilotId = pilotId || this.getPilotId();
    if (!currentPilotId) {
      return Object.values(this.getStoreContent() || {});
    }
    return Object.values(this.getStoreContent() || {}).filter(f => f.pilotId === currentPilotId);
  },

  getNumberOfFlights(pilotId) {
    return this.getFlightsByPilot(pilotId).length;
  },

  getNumberOfFlightsThisYear(pilotId) {
    const date = new Date();
    const year = date.getFullYear();

    return this.getFlightsByPilot(pilotId)
      .reduce(
        (numberOfFlights, flight) => {
          if (flight.date.substring(0, 4) === year.toString()) {
            return ++numberOfFlights;
          }
          return numberOfFlights;
        },
        0
      );
  },

  /**
   * @param {function} statFilter - function that returns true or false depending on parsed object to it
   * @returns {{total: number, thisYear: number}} - flight statistics for given filter
   * e.g. total flights and flights for this year at particular site
   */
  getFlightStats(statFilter) {
    const date = new Date();
    const year = date.getFullYear();
    const numberOfFlights = {
      total: 0,
      thisYear: 0
    };

    Object.values(this.getStoreContent() || {}).forEach(flight => {
      if (statFilter(flight)) {
        numberOfFlights.total++;

        if (flight.date.substring(0, 4) === year.toString()) {
          numberOfFlights.thisYear++;
        }
      }
    });

    return numberOfFlights;
  },

  /**
   * @param {number} gliderId
   * @returns {object} - number of flights for given glider recorded in App
   * keys: total, thisYear
   */
  getNumberOfFlightsOnGlider(gliderId) {
    return this.getFlightStats(flight => flight.gliderId === gliderId);
  },

  /**
   * @param {number} siteId
   * @returns {object} - number of flights at given site
   * keys: total, thisYear
   */
  getNumberOfFlightsAtSite(siteId) {
    return this.getFlightStats(flight => flight.siteId === siteId);
  },

  /**
   * @returns {number} - number of sites which pilot flew at and has flight record in App
   */
  getNumberOfVisitedSites(pilotId) {
    return this.getFlightsByPilot(pilotId)
      .reduce(
        Util.uniqueValues('siteId'),
        []
      )
      .length;
  },

  /**
   * @returns {number} - number of gliders which pilot used and has flight record in App
   */
  getNumberOfUsedGliders(pilotId) {
    return this.getFlightsByPilot(pilotId)
      .reduce(
        Util.uniqueValues('gliderId'),
        []
      )
      .length;
  },

  /**
   * @returns {number} - airtime of all flights recorded in App
   */
  getTotalAirtime(pilotId) {
    const flights = this.getFlightsByPilot(pilotId);
    return flights.reduce((sum, { airtime }) => (sum + airtime), 0);
  },

  /**
   * @param {number} gliderId
   * @returns {number} - airtime for given glider recorded in App
   */
  getGliderAirtime(gliderId) {
    return Object.values(this.getStoreContent() || {})
      .reduce(
        (totalAirtime, flight) => {
          if (flight.gliderId === gliderId) {
            totalAirtime += flight.airtime;
          }
          return totalAirtime;
        },
        0
      );
  },

  /**
   * Get cached list output, recomputing only when store content changes
   * @returns {Array} - cached list output
   */
  getListOutputCached() {
    const storeContent = this.getStoreContent();
    if (!storeContent || storeContent.error) {
      this._listOutputCache = null;
      return storeContent;
    }

    // Check if store content or any dependency used by getListOutput changed
    const currentStoreVersion = this._getStoreVersion(storeContent, {
      revision: dataService.storeRevision,
      pilot: dataService.getStoreContent('pilot'),
      sites: dataService.getStoreContent('sites'),
      gliders: dataService.getStoreContent('gliders')
    });
    if (this._listOutputCache && this._listOutputCacheVersion === currentStoreVersion) {
      return this._listOutputCache.output;
    }

    // Recompute
    const output = this.getListOutput();
    this._listOutputCache = { output, storeContent };
    this._listOutputCacheVersion = currentStoreVersion;
    return output;
  },

  _getStoreVersion(storeContent, context) {
    // Use the latest update across all records, not just the last key: editing
    // an old flight must also invalidate the cached list.
    const keys = Object.keys(storeContent);
    if (keys.length === 0) return 'empty';

    let latestUpdatedAt = '';
    keys.forEach(key => {
      const updatedAt = storeContent[key] && storeContent[key].updatedAt;
      if (updatedAt && updatedAt > latestUpdatedAt) {
        latestUpdatedAt = updatedAt;
      }
    });

    const baseVersion = `${keys.length}:${latestUpdatedAt}`;
    if (!context) {
      return baseVersion;
    }

    const pilot = context.pilot || {};
    const pilotVersion = `${pilot.altitudeUnit || ''}:${pilot.distanceUnit || ''}`;
    return `${baseVersion}|pilot:${pilotVersion}|sites:${this._getNamedRecordsVersion(context.sites)}` +
      `|gliders:${this._getNamedRecordsVersion(context.gliders)}|revision:${context.revision}`;
  },

  _getNamedRecordsVersion(records) {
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
      return `${key}:${record.updatedAt || ''}:${record.name || ''}`;
    }).join(';');
    return `${keys.length}:${signature}`;
  }
};


FlightModel = Object.assign({}, BaseModel, FlightModel);
export default FlightModel;
