import Sequelize from 'sequelize';
import Flight from '../../orm/models/flights';
import FlightGroup from '../../orm/models/flight-groups';
import GroupMember from '../../orm/models/group-members';
import Pilot from '../../orm/models/pilots';


const { Op } = Sequelize;


function plainRecord(record) {
  return record && typeof record.get === 'function'
    ? record.get({ plain: true })
    : record;
}


function getPilotName(pilot) {
  if (!pilot) {
    return null;
  }
  return pilot.userName || pilot.email || null;
}


function uniqueNumberIds(records, field) {
  return [ ...new Set(
    (records || [])
      .map(record => record && record[field])
      .filter(value => value !== null && value !== undefined)
      .map(value => Number(value))
      .filter(value => Number.isInteger(value))
  ) ];
}


function laterTimestamp(current, next) {
  if (!next) {
    return current;
  }
  if (!current) {
    return next;
  }
  const currentTime = new Date(current).getTime();
  const nextTime = new Date(next).getTime();
  if (!Number.isFinite(nextTime)) {
    return current;
  }
  if (!Number.isFinite(currentTime) || nextTime > currentTime) {
    return next;
  }
  return current;
}


/**
 * Computes per-site pilot lists and start counts from the flights visible to
 * the requesting pilot: own flights, public flights, and flights shared with
 * one of the pilot's groups.
 * @param {object} pilot - sequelize pilot instance
 * @returns {Promise.<Array<object>>}
 */
export async function getSiteStats(pilot) {
  if (!pilot || pilot.id === null || pilot.id === undefined) {
    return [];
  }

  const pilotId = Number(pilot.id);
  const memberships = await GroupMember.findAll({
    where: { pilotId },
    attributes: [ 'groupId' ]
  });
  const groupIds = uniqueNumberIds(memberships, 'groupId');

  let groupFlightIds = [];
  if (groupIds.length) {
    const links = await FlightGroup.findAll({
      where: { groupId: { [Op.in]: groupIds } },
      attributes: [ 'flightId' ]
    });
    groupFlightIds = uniqueNumberIds(links, 'flightId');
  }

  const accessConditions = [
    { pilotId },
    { visibility: 'public' }
  ];
  if (groupFlightIds.length) {
    accessConditions.push({
      visibility: 'groups',
      id: { [Op.in]: groupFlightIds }
    });
  }

  const records = await Flight.findAll({
    where: {
      see: true,
      siteId: { [Op.ne]: null },
      [Op.or]: accessConditions
    },
    attributes: ['siteId', 'pilotId', 'updatedAt']
  });

  const flights = (records || [])
    .map(plainRecord)
    .filter(flight => (
      flight &&
      flight.see !== false &&
      flight.siteId !== null &&
      flight.siteId !== undefined &&
      Number(flight.siteId) !== 0
    ));

  if (!flights.length) {
    return [];
  }

  const pilotIds = uniqueNumberIds(flights, 'pilotId');
  const pilotRecords = pilotIds.length
    ? await Pilot.findAll({
      where: { id: { [Op.in]: pilotIds } },
      attributes: ['id', 'userName', 'email']
    })
    : [];

  const pilotNamesById = {};
  const currentPilotName = getPilotName(pilot);
  if (currentPilotName) {
    pilotNamesById[String(pilotId)] = currentPilotName;
  }
  (pilotRecords || []).forEach(record => {
    const pilotRecord = plainRecord(record);
    const name = getPilotName(pilotRecord);
    if (pilotRecord && pilotRecord.id !== null && pilotRecord.id !== undefined && name) {
      pilotNamesById[String(pilotRecord.id)] = name;
    }
  });

  const statsBySite = {};
  flights.forEach(flight => {
    const siteKey = String(flight.siteId);
    const flightPilotKey = String(flight.pilotId);
    if (!statsBySite[siteKey]) {
      statsBySite[siteKey] = {
        id: flight.siteId,
        see: true,
        pilotNames: [],
        startCountAll: 0,
        startCountMy: 0,
        updatedAt: null,
        pilotNameKeys: {}
      };
    }
    const stats = statsBySite[siteKey];
    stats.startCountAll += 1;
    if (Number(flight.pilotId) === pilotId) {
      stats.startCountMy += 1;
    }
    const pilotName = pilotNamesById[flightPilotKey];
    if (pilotName) {
      const nameKey = pilotName.toLowerCase();
      if (!stats.pilotNameKeys[nameKey]) {
        stats.pilotNameKeys[nameKey] = true;
        stats.pilotNames.push(pilotName);
      }
    }
    stats.updatedAt = laterTimestamp(stats.updatedAt, flight.updatedAt);
  });

  return Object.keys(statsBySite)
    .map(key => statsBySite[key])
    .map(stats => {
      delete stats.pilotNameKeys;
      stats.pilotNames.sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()));
      return stats;
    })
    .sort((a, b) => Number(a.id) - Number(b.id));
}


export default getSiteStats;
