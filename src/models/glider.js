import BaseModel from './base-model';
import dataService from '../services/data-service';
import GliderInspectionModel from './glider-inspection';
import Util from '../utils/util';
import { normalizeTags } from '../utils/tags';


// Show a warning this long before an inspection is actually due.
const INSPECTION_WARNING_MONTHS = 3;
const INSPECTION_WARNING_HOURS = 20;


let GliderModel = {
  keys: {
    single: 'glider',
    plural: 'gliders'
  },

  formValidationConfig: {
    name: {
      isRequired: true,
      method: 'text',
      rules: {
        defaultVal: '',
        maxLength: 100,
        field: 'Glider name'
      }
    },
    initialFlightNum: {
      method: 'number',
      rules: {
        min: 0,
        round: true,
        defaultVal: 0,
        field: 'Initial Number of Flights'
      }
    },
    hours: {
      method: 'number',
      rules: {
        min: 0,
        round: true,
        defaultVal: 0,
        field: 'Initial Airtime'
      }
    },
    minutes: {
      method: 'number',
      rules: {
        min: 0,
        round: true,
        defaultVal: 0,
        field: 'Initial Airtime'
      }
    },
    inspectionIntervalMonths: {
      method: 'number',
      rules: {
        min: 1,
        round: true,
        defaultVal: 24,
        field: 'Inspection interval (months)'
      }
    },
    inspectionIntervalHours: {
      method: 'number',
      rules: {
        min: 1,
        round: true,
        defaultVal: 150,
        field: 'Inspection interval (hours)'
      }
    },
    size: {
      method: 'text',
      rules: {
        defaultVal: '',
        maxLength: 50,
        field: 'Glider size'
      }
    },
    enClass: {
      method: 'text',
      rules: {
        defaultVal: '',
        maxLength: 10,
        field: 'EN class'
      }
    },
    gliderType: {
      method: 'text',
      rules: {
        defaultVal: '',
        maxLength: 100,
        field: 'Glider type'
      }
    },
    buyDate: {
      method: 'date',
      rules: {
        defaultVal: '',
        field: 'Buy date'
      }
    },
    manufactureDate: {
      method: 'date',
      rules: {
        defaultVal: '',
        field: 'Manufacture date'
      }
    },
    serialNumber: {
      method: 'text',
      rules: {
        defaultVal: '',
        maxLength: 100,
        field: 'Serial number'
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
   * Builds inspection status from the glider schedule and its inspections.
   * @param {object} glider - raw glider record
   * @param {number} totalAirtime - total glider airtime in minutes
   * @returns {object}
   */
  getInspectionStatus(glider, totalAirtime) {
    const intervalMonths = (glider.inspectionIntervalMonths !== null && glider.inspectionIntervalMonths !== undefined)
      ? glider.inspectionIntervalMonths
      : 24;
    const intervalHours = (glider.inspectionIntervalHours !== null && glider.inspectionIntervalHours !== undefined)
      ? glider.inspectionIntervalHours
      : 150;
    const intervalMinutes = intervalHours * 60;
    const inspections = GliderInspectionModel.getInspectionsForGlider(glider.id);
    const lastInspection = inspections.length ? inspections[0] : null;
    const airtimeAtInspection = lastInspection && lastInspection.airtimeAtInspection !== null
      ? lastInspection.airtimeAtInspection
      : 0;
    const airtimeSinceInspection = Math.max(0, totalAirtime - airtimeAtInspection);
    const nextDueAirtime = airtimeAtInspection + intervalMinutes;
    const airtimeUntilDue = Math.max(0, nextDueAirtime - totalAirtime);
    const today = Util.today();
    const nextDueDate = lastInspection ? Util.addMonths(lastInspection.date, intervalMonths) : null;
    const dueByDate = !!nextDueDate && nextDueDate <= today;
    const dueByAirtime = totalAirtime >= nextDueAirtime;
    const inspectionDue = dueByDate || dueByAirtime;

    const warningDate = Util.addMonths(today, INSPECTION_WARNING_MONTHS);
    const warningByDate = !inspectionDue && !!nextDueDate && nextDueDate <= warningDate;
    const warningByAirtime = !inspectionDue &&
      airtimeUntilDue <= INSPECTION_WARNING_HOURS * 60;
    const inspectionWarning = warningByDate || warningByAirtime;
    let inspectionStatus = 'ok';
    if (inspectionDue) {
      inspectionStatus = 'due';
    } else if (inspectionWarning) {
      inspectionStatus = 'warning';
    }

    const reasons = [];
    const warningReasons = [];
    const formattedInspections = inspections.map(inspection => Object.assign({}, inspection, {
      formattedDate: Util.formatDate(inspection.date),
      formattedAirtimeAtInspection: Util.formatTime(inspection.airtimeAtInspection)
    }));

    if (dueByDate) {
      reasons.push(`time limit exceeded (${intervalMonths}-month interval ended on ${Util.formatDate(nextDueDate)})`);
    }
    if (dueByAirtime) {
      reasons.push(lastInspection
        ? `airtime limit exceeded (${Util.formatTime(airtimeSinceInspection)} of ${intervalHours} h flown since the last inspection)`
        : `airtime limit exceeded (${Util.formatTime(airtimeSinceInspection)} of ${intervalHours} h flown in total)`);
    }
    if (!lastInspection && dueByAirtime) {
      reasons.unshift('no inspection is recorded');
    }

    if (warningByDate) {
      warningReasons.push(`time limit approaching (${intervalMonths}-month interval ends on ${Util.formatDate(nextDueDate)})`);
    }
    if (warningByAirtime) {
      warningReasons.push(lastInspection
        ? `airtime limit approaching (${Util.formatTime(airtimeUntilDue)} remaining of ${intervalHours} h)`
        : `airtime limit approaching (${Util.formatTime(airtimeUntilDue)} remaining of ${intervalHours} h in total)`);
    }
    if (!lastInspection && warningByAirtime) {
      warningReasons.unshift('no inspection is recorded');
    }

    return {
      inspectionIntervalMonths: intervalMonths,
      inspectionIntervalHours: intervalHours,
      inspectionIntervalMinutes: intervalMinutes,
      lastInspection: lastInspection ? formattedInspections[0] : null,
      inspections: formattedInspections,
      airtimeAtInspection,
      airtimeSinceInspection,
      airtimeUntilDue,
      nextDueDate,
      nextDueAirtime,
      dueByDate,
      dueByAirtime,
      dueSoonByDate: warningByDate,
      dueSoonByAirtime: warningByAirtime,
      inspectionDue,
      inspectionDueReason: reasons.join('; '),
      inspectionWarning,
      inspectionWarningReason: warningReasons.join('; '),
      inspectionStatus,
      inspectionSignature: [
        lastInspection ? lastInspection.id : 'none',
        nextDueDate || '',
        nextDueAirtime,
        inspectionStatus
      ].join(':')
    };
  },

  /**
   * @returns {Object[]} - own gliders with a due or soon-due inspection
   */
  getInspectionAlerts() {
    const storeContent = this.getStoreContent();
    if (!storeContent || storeContent.error) {
      return [];
    }

    // require FlightModel here so as to avoid circle requirements
    const FlightModel = require('./flight').default;
    const pilotId = dataService.store.pilot && dataService.store.pilot.id;

    return Object.values(storeContent)
      .filter(glider => glider.pilotId === pilotId)
      .map(glider => {
        const trueAirtime = glider.initialAirtime + FlightModel.getGliderAirtime(glider.id);
        const inspection = this.getInspectionStatus(glider, trueAirtime);

        return {
          id: glider.id,
          name: glider.name,
          inspectionDue: inspection.inspectionDue,
          inspectionDueReason: inspection.inspectionDueReason,
          inspectionWarning: inspection.inspectionWarning,
          inspectionWarningReason: inspection.inspectionWarningReason,
          inspectionStatus: inspection.inspectionStatus,
          inspectionSignature: inspection.inspectionSignature
        };
      })
      .filter(glider => glider.inspectionStatus !== 'ok');
  },

  /**
   * @returns {Object[]} - own gliders with a due inspection
   */
  getDueInspections() {
    return this.getInspectionAlerts().filter(glider => glider.inspectionDue);
  },

  /**
   * Prepare data to show to user
   * @returns {array|null|object} - array of gliders
   * null - if no data in front end
   * error object - if data wasn't loaded due to error
   */
  getListOutput() {
    const storeContent = this.getStoreContent();
    if (!storeContent || storeContent.error) {
      return storeContent;
    }

    // require FlightModel here so as to avoid circle requirements
    const FlightModel = require('./flight').default;

    return Object.values(storeContent).map(glider => {
      const trueAirtime = glider.initialAirtime + FlightModel.getGliderAirtime(glider.id);
      const inspection = this.getInspectionStatus(glider, trueAirtime);

      return {
        id: glider.id,
        name: glider.name,
        pilotName: glider.pilotName,
        pilotId: glider.pilotId,
        trueFlightNum: glider.initialFlightNum + FlightModel.getNumberOfFlightsOnGlider(glider.id).total,
        trueAirtime: trueAirtime,
        size: glider.size || null,
        enClass: glider.enClass || null,
        gliderType: glider.gliderType || null,
        serialNumber: glider.serialNumber || null,
        buyDate: glider.buyDate || null,
        manufactureDate: glider.manufactureDate || null,
        lastInspectionDate: inspection.lastInspection ? inspection.lastInspection.date : null,
        inspectionIntervalMonths: inspection.inspectionIntervalMonths,
        inspectionIntervalHours: inspection.inspectionIntervalHours,
        airtimeSinceInspection: inspection.airtimeSinceInspection,
        inspectionDue: inspection.inspectionDue,
        inspectionDueReason: inspection.inspectionDueReason,
        inspectionSignature: inspection.inspectionSignature,
        nextInspectionDate: inspection.nextDueDate,
        tags: normalizeTags(glider.tags)
      };
    });
  },

  /**
   * Prepare data to show to user
   * @param {string} gliderId
   * @returns {object|null} - glider
   * null - if no data in front end
   * error object - if data wasn't loaded due to error
   */
  getItemOutput(gliderId) {
    const glider = this.getStoreContent(gliderId);
    if (!glider || glider.error) {
      return glider;
    }

    // require FlightModel here so as to avoid circle requirements
    const FlightModel = require('./flight').default;

    const flightNumObj = FlightModel.getNumberOfFlightsOnGlider(glider.id);
    const trueFlightNum = glider.initialFlightNum + flightNumObj.total;
    const flightNumThisYear = flightNumObj.thisYear;
    const trueAirtime = glider.initialAirtime + FlightModel.getGliderAirtime(glider.id);
    const inspection = this.getInspectionStatus(glider, trueAirtime);

    return {
      id: glider.id,
      name: glider.name,
      remarks: glider.remarks,
      initialFlightNum: glider.initialFlightNum,
      initialAirtime: glider.initialAirtime,
      trueFlightNum: trueFlightNum,
      trueAirtime: trueAirtime,
      flightNumThisYear: flightNumThisYear,
      size: glider.size || null,
      enClass: glider.enClass || null,
      gliderType: glider.gliderType || null,
      buyDate: glider.buyDate || null,
      manufactureDate: glider.manufactureDate || null,
      serialNumber: glider.serialNumber || null,
      inspectionIntervalMonths: inspection.inspectionIntervalMonths,
      inspectionIntervalHours: inspection.inspectionIntervalHours,
      inspection: inspection,
      tags: normalizeTags(glider.tags),
      pilotName: glider.pilotName,
      pilotId: glider.pilotId
    };
  },

  /**
   * Prepare data to show to user
   * @param {number} gliderId
   * @returns {object|null} - glider
   * null - if no data in front end
   * error object - if data wasn't loaded due to error
   */
  getEditOutput(gliderId) {
    if (gliderId === undefined) {
      return this.getNewItemOutput();
    }

    const glider = this.getStoreContent(gliderId);
    if (!glider || glider.error) {
      return glider;
    }

    // If initialFlightNum or hours or minutes is 0 show empty string to user
    // So user won't need to erase 0 before entering other value
    const initialFlightNum = glider.initialFlightNum || '';
    const hoursMinutes = Util.getHoursMinutes(glider.initialAirtime);

    return {
      id: glider.id,
      name: glider.name,
      initialFlightNum: initialFlightNum.toString(),
      hours: hoursMinutes.hours ? hoursMinutes.hours.toString() : '',
      minutes: hoursMinutes.minutes ? hoursMinutes.minutes.toString() : '',
      inspectionIntervalMonths: (glider.inspectionIntervalMonths || 24).toString(),
      inspectionIntervalHours: (glider.inspectionIntervalHours || 150).toString(),
      size: glider.size || '',
      enClass: glider.enClass || '',
      gliderType: glider.gliderType || '',
      buyDate: glider.buyDate || '',
      manufactureDate: glider.manufactureDate || '',
      serialNumber: glider.serialNumber || '',
      remarks: glider.remarks,
      tags: normalizeTags(glider.tags)
    };
  },

  /**
   * Prepare data to show to user
   * @returns {object|null} - glider
   * null - if no data in front end
   * error object - if data wasn't loaded due to error
   */
  getNewItemOutput() {
    const storeContent = this.getStoreContent();
    if (!storeContent || storeContent.error) {
      return storeContent;
    }

    return {
      name: '',
      initialFlightNum: '',
      hours: '',
      minutes: '',
      inspectionIntervalMonths: '24',
      inspectionIntervalHours: '150',
      size: '',
      enClass: '',
      gliderType: '',
      buyDate: '',
      manufactureDate: '',
      serialNumber: '',
      remarks: '',
      tags: []
    };
  },

  /**
   * Fills empty fields with their defaults
   * takes only fields that should be send to the server
   * modifies some values how they should be stored in DB
   * @param {object} newGlider
   * @returns {object} - glider ready to send to the server
   */
  getDataForServer(newGlider) {
    // Set default values to empty fields
    newGlider = this.setDefaultValues(newGlider);

    // Return only fields which will be send to the server
    return {
      id: newGlider.id,
      name: newGlider.name,
      initialFlightNum: parseInt(newGlider.initialFlightNum),
      initialAirtime: parseInt(newGlider.hours) * 60 + parseInt(newGlider.minutes),
      inspectionIntervalMonths: parseInt(newGlider.inspectionIntervalMonths),
      inspectionIntervalHours: parseInt(newGlider.inspectionIntervalHours),
      size: newGlider.size || null,
      enClass: newGlider.enClass || null,
      gliderType: newGlider.gliderType || null,
      buyDate: newGlider.buyDate || null,
      manufactureDate: newGlider.manufactureDate || null,
      serialNumber: newGlider.serialNumber || null,
      remarks: newGlider.remarks,
      tags: normalizeTags(newGlider.tags)
    };
  },

  /**
   * @param {number} gliderId - assumption: glider id exists
   * @returns {string|null} - glider's name or null if no glider with given id
   */
  getGliderName(gliderId) {
    const getStoreContent = this.getStoreContent(gliderId);
    return !getStoreContent.error ? getStoreContent.name : null;
  },

  /**
   * @returns {number|null} - id of last created glider or null if no gliders yet
   */
  getLastAddedId() {
    const storeContent = this.getStoreContent();
    if (!storeContent || storeContent.error || !Object.keys(storeContent).length) {
      return null;
    }

    const lastAddedGlider = Object.values(storeContent).reduce((lastAdded, glider) => {
      return lastAdded.createdAt > glider.createdAt ? lastAdded : glider;
    });
    return lastAddedGlider.id;
  },

  /**
   * This presentation is required for dropdown options
   * @returns {Array} - array of objects where value is glider id, text is glider name
   */
  getGliderValueTextList() {
    const gliders = Object.values(this.getStoreContent() || {});
    const currentPilotId = dataService.store.pilot && dataService.store.pilot.id;

    const own = [];
    const buddy = [];

    gliders.forEach(g => {
      if (g.pilotId === currentPilotId) {
        own.push({ value: g.id, text: g.name });
      } else {
        const label = g.pilotName || 'Unknown';
        buddy.push({ value: g.id, text: g.name + ' (' + label + ')' });
      }
    });

    const result = [];
    own.forEach(o => result.push(o));
    if (own.length > 0 && buddy.length > 0) {
      result.push({ value: '--', text: '---', disabled: true });
    }
    buddy.forEach(b => result.push(b));

    return result;
  }
};


GliderModel = Object.assign({}, BaseModel, GliderModel);
export default GliderModel;
