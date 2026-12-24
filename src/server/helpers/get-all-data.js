import errorTypes from '../../errors/error-types';
import getPilotValuesForFrontend from './get-pilot-values';
import getTagSuggestions from './tag-suggestions';
import attachFlightListSummaries from './flight-list-summaries';
import KoiflyError from '../../errors/error';
import { normalizeLastModified } from './last-modified';
import ormConstants from '../../constants/orm-constants';
import Sequelize from 'sequelize';

import Buddy from '../../orm/models/buddies';
import Flight from '../../orm/models/flights';
import Site from '../../orm/models/sites';
import Glider from '../../orm/models/gliders';
import GliderInspection from '../../orm/models/glider-inspections';
import Pilot from '../../orm/models/pilots';


const DAY_MS = 24 * 60 * 60 * 1000;
const FLIGHT_LIST_EXCLUDED_ATTRIBUTES = ['igc', 'igcFileName', 'xcResults', 'terrainProfile', 'notes'];
const EMPTY_FLIGHT_STATS = {
  totalCount: 0,
  totalAirtime: 0,
  thisYearCount: 0,
  siteCount: 0,
  gliderCount: 0,
  lastFlightDate: null
};


function toDate(value) {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
}


/**
 * @param {Object[]} sequelizeRecordInstances - DB records set
 * @returns {Object[]} array of DB records with plain values
 * or in case of deleted instance just its id and deleted date
 * Note: this method was designed for use with sequelize record instances
 * which can be deleted (have property 'see')
 * don't use it for pilot records
 */
function getRecordsValues(sequelizeRecordInstances) {
  return sequelizeRecordInstances.map(record => {
    const values = record && typeof record.get === 'function'
      ? record.get({ plain: true })
      : record;
    let see;
    if (values && values.see !== undefined) {
      see = values.see;
    } else if (record) {
      see = record.see;
    }
    // If instance was deleted
    // user doesn't need its content
    if (see === false || see === 0) {
      return {
        id: record.id,
        see: false,
        updatedAt: record.updatedAt
      };
    }
    // {plain = true} will only return the values of sequelize record instance
    // (omits sequelize methods and additional stuff)
    return values;
  });
}


/**
 * Adds pilotName to all visible items in the given array.
 * @param {Object[]} records
 * @param {string} name
 */
function addPilotName(records, name) {
  records.forEach(r => {
    if (r.see !== false) {
      r.pilotName = name;
    }
  });
}


/**
 * Calculates maxLastModified, sets lastModified and pilot, and returns result.
 * @param {Object} result
 * @param {Date|null} maxLastModified
 * @param {Object} pilot
 * @returns {Object}
 */
function finalizeResult(result, maxLastModified, pilot) {
  let latest = toDate(maxLastModified);

  // Only iterate over known array fields, not flightStats object
  ['flights', 'sites', 'gliders', 'buddies', 'gliderInspections'].forEach(key => {
    (result[key] || []).forEach(record => {
      const updatedAt = record ? toDate(record.updatedAt) : null;
      if (updatedAt && (!latest || updatedAt > latest)) {
        latest = updatedAt;
      }
    });
  });

  const pilotValues = getPilotValuesForFrontend(pilot);

  // Stats are always computed from ALL flights, including incremental loads.
  const flightStats = result.flightStats || EMPTY_FLIGHT_STATS;

  let daysSinceLastFlight = null;
  if (flightStats.lastFlightDate) {
    const lastFlightTime = flightStats.lastFlightDate instanceof Date
      ? flightStats.lastFlightDate.getTime()
      : Date.parse(flightStats.lastFlightDate);
    if (Number.isFinite(lastFlightTime)) {
      daysSinceLastFlight = Math.floor((Date.now() - lastFlightTime) / DAY_MS);
    }
  }

  const pilotStats = {
    flightNumTotal: (pilot.initialFlightNum || 0) + flightStats.totalCount,
    flightNumThisYear: flightStats.thisYearCount,
    airtimeTotal: (pilot.initialAirtime || 0) + flightStats.totalAirtime,
    siteNum: flightStats.siteCount,
    gliderNum: flightStats.gliderCount,
    daysSinceLastFlight
  };

  return getTagSuggestions().then(tagSuggestions => {
    result.tagSuggestions = tagSuggestions;
    result.lastModified = latest;
    result.pilot = { ...pilotValues, ...pilotStats };
    return result;
  });
}


/**
 * Returns buddy relationships for a given pilot, with other pilot info attached.
 * @param {number} pilotId
 * @returns {Promise<Array>}
 */
function getBuddyRecords(pilotId) {
  return Buddy
    .findAll({
      where: {
        [Sequelize.Op.or]: [
          { requesterId: pilotId },
          { addresseeId: pilotId }
        ]
      },
      include: [
        { model: Pilot, as: 'Requester', attributes: ['id', 'userName', 'email'] },
        { model: Pilot, as: 'Addressee', attributes: ['id', 'userName', 'email'] }
      ]
    })
    .then(buddies => {
      return buddies.map(b => {
        const otherPilot = b.requesterId === pilotId
          ? b.Addressee
          : b.Requester;
        return {
          id: b.id,
          see: true,
          requesterId: b.requesterId,
          addresseeId: b.addresseeId,
          status: b.status,
          otherPilot: {
            id: otherPilot.id,
            userName: otherPilot.userName,
            email: otherPilot.email
          },
          isIncoming: b.addresseeId === pilotId,
          createdAt: b.createdAt,
          updatedAt: b.updatedAt
        };
      });
    });
}


/**
 * Computes flight statistics from ALL flights (using COUNT/SUM/MAX queries, not
 * loading all records). Used for both initial and incremental loads so pilot
 * totals never reset.
 * @param {number} pilotId
 * @returns {Promise<Object>} - { totalCount, totalAirtime, thisYearCount, siteCount, gliderCount, lastFlightDate }
 */
function computeFlightStats(pilotId) {
  const whereQuery = { pilotId, see: true };
  const currentYear = new Date().getFullYear();

  return Promise.all([
    // Total count
    Flight.count({ where: whereQuery }),
    // Total airtime (sum)
    Flight.sum('airtime', { where: whereQuery }),
    // This year count
    Flight.count({
      where: {
        ...whereQuery,
        date: { [Sequelize.Op.gte]: `${currentYear}-01-01` }
      }
    }),
    // Distinct site count
    Flight.count({
      where: whereQuery,
      distinct: true,
      col: 'siteId'
    }),
    // Distinct glider count
    Flight.count({
      where: whereQuery,
      distinct: true,
      col: 'gliderId'
    }),
    // Last flight date for daysSinceLastFlight
    Flight.max('date', { where: whereQuery })
  ]).then(([totalCount, totalAirtime, thisYearCount, siteCount, gliderCount, lastFlightDate]) => ({
    totalCount,
    totalAirtime: totalAirtime || 0,
    thisYearCount,
    siteCount,
    gliderCount,
    lastFlightDate: lastFlightDate || null
  }));
}


/**
 * Adds inspection records for all gliders currently visible to the pilot.
 * Inspection saves touch the glider's updatedAt, so incremental loads include
 * the glider and its inspections.
 * @param {object} result
 * @returns {Promise}
 */
function addGliderInspections(result) {
  const gliderIds = (result.gliders || [])
    .filter(glider => glider.see !== false)
    .map(glider => glider.id);

  if (!gliderIds.length) {
    result.gliderInspections = [];
    return Promise.resolve();
  }

  return GliderInspection
    .findAll({
      where: { gliderId: { [Sequelize.Op.in]: gliderIds } },
      order: [['date', 'DESC'], ['id', 'DESC']]
    })
    .then(inspections => {
      result.gliderInspections = getRecordsValues(inspections);
    });
}


/**
 * @param {object} pilot - sequelize pilot instance
 * @param {string|Date|null} dateFromInput - If provided, only changes since that date are returned
 * @returns {Promise.<{pilot: Object[], flights: Object[], sites: Object[], gliders: Object[], lastModified: Date, flightStats: Object}>}
 * lastModified - is the date of last modification in DB
 * flightStats - computed from ALL flights (totalCount, totalAirtime, thisYearCount, siteCount, gliderCount, lastFlightDate)
 */
function getAllData(pilot, dateFromInput) {
  const result = {};
  const dateFrom = normalizeLastModified(dateFromInput);
  const isIncremental = Boolean(dateFrom);

  // If no dateFrom => it's first request from the user, so retrieve all visible data
  // without IGC blobs. Incremental loads must include deleted tombstones (see:false).
  let maxLastModified = toDate(pilot.updatedAt);
  if (dateFrom && (!maxLastModified || dateFrom > maxLastModified)) {
    maxLastModified = dateFrom;
  }

  const whereQuery = { pilotId: pilot.id };
  const siteWhereQuery = {};
  if (isIncremental) {
    whereQuery.updatedAt = { [Sequelize.Op.gt]: dateFrom };
    siteWhereQuery.updatedAt = { [Sequelize.Op.gt]: dateFrom };
  }

  const ownFlightsPromise = isIncremental
    ? Flight.findAll({
      where: whereQuery,
      attributes: { exclude: FLIGHT_LIST_EXCLUDED_ATTRIBUTES },
      order: [ ['updatedAt', 'DESC'] ]
    })
    : Flight.scope(ormConstants.SCOPES.list).findAll({
      where: whereQuery,
      order: [ ['updatedAt', 'DESC'] ]
    });
  const sitesPromise = isIncremental
    ? Site.findAll({ where: siteWhereQuery })
    : Site.scope(ormConstants.SCOPES.visible).findAll({ where: siteWhereQuery });
  const glidersPromise = isIncremental
    ? Glider.findAll({ where: whereQuery })
    : Glider.scope(ormConstants.SCOPES.visible).findAll({ where: whereQuery });

  // Build promises array - always include flights, sites, gliders, buddies, stats
  const promises = [
    ownFlightsPromise,
    sitesPromise,
    glidersPromise,
    getBuddyRecords(pilot.id),
    computeFlightStats(pilot.id)
  ];

  // Promise.all resolves only if every promises in the given list resolves
  return Promise
    .all(promises)
    .then(recordsSet => {
      // Values appear in the same order as we requested for them
      const ownFlights = getRecordsValues(recordsSet[0]);
      result.flights = ownFlights;
      result.sites = getRecordsValues(recordsSet[1]);
      result.gliders = getRecordsValues(recordsSet[2]);
      result.buddies = recordsSet[3];
      result.flightStats = recordsSet[4];

      // Add pilotName to own items
      const ownName = pilot.userName || pilot.email;
      addPilotName(result.flights, ownName);
      addPilotName(result.gliders, ownName);

      // Fetch accepted buddies' flights and gliders and merge in
      const acceptedBuddies = recordsSet[3].filter(b => b.status === 'accepted');

      if (acceptedBuddies.length > 0) {
        // Batch fetch all buddy flights/gliders in single query using IN clause
        const buddyPilotIds = acceptedBuddies.map(b => b.otherPilot.id);
        const buddyWhere = { pilotId: { [Sequelize.Op.in]: buddyPilotIds } };
        if (isIncremental) {
          buddyWhere.updatedAt = { [Sequelize.Op.gt]: dateFrom };
        }

        // Limit initial buddy data load to prevent timeout (incremental loads use updatedAt filter)
        const buddyLimit = isIncremental ? null : 100;

        const buddyFlightsPromise = isIncremental
          ? Flight.findAll({
            where: buddyWhere,
            attributes: { exclude: FLIGHT_LIST_EXCLUDED_ATTRIBUTES },
            order: [ ['updatedAt', 'DESC'] ]
          })
          : Flight.scope(ormConstants.SCOPES.list).findAll({
            where: buddyWhere,
            limit: buddyLimit,
            order: [ ['updatedAt', 'DESC'] ]
          });
        const buddyGlidersPromise = isIncremental
          ? Glider.findAll({ where: buddyWhere })
          : Glider.scope(ormConstants.SCOPES.visible).findAll({ where: buddyWhere });

        return Promise.all([
          buddyFlightsPromise,
          buddyGlidersPromise
        ]).then(([buddyFlights, buddyGliders]) => {
          // Group by pilotId for efficient merging
          const flightsByPilot = {};
          const glidersByPilot = {};
          buddyFlights.forEach(f => {
            (flightsByPilot[f.pilotId] = flightsByPilot[f.pilotId] || []).push(f);
          });
          buddyGliders.forEach(g => {
            (glidersByPilot[g.pilotId] = glidersByPilot[g.pilotId] || []).push(g);
          });

          acceptedBuddies.forEach(buddy => {
            const buddyName = buddy.otherPilot.userName || buddy.otherPilot.email;
            const pilotId = buddy.otherPilot.id;

            (flightsByPilot[pilotId] || []).forEach(f => {
              const record = getRecordsValues([ f ])[0];
              if (record.see !== false) {
                record.pilotName = buddyName;
              }
              result.flights.push(record);
            });
            (glidersByPilot[pilotId] || []).forEach(g => {
              const record = getRecordsValues([ g ])[0];
              if (record.see !== false) {
                record.pilotName = buddyName;
              }
              result.gliders.push(record);
            });
          });

          return attachFlightListSummaries(result.flights)
            .then(() => addGliderInspections(result))
            .then(() => finalizeResult(result, maxLastModified, pilot));
        });
      }

      return attachFlightListSummaries(result.flights)
        .then(() => addGliderInspections(result))
        .then(() => finalizeResult(result, maxLastModified, pilot));
    })
    .catch(err => {
      // eslint-disable-next-line no-console
      console.error('getAllData error:', err);
      throw new KoiflyError(errorTypes.DB_READ_ERROR);
    });
}

export default getAllData;
