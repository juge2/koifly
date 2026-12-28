import Sequelize from 'sequelize';
import errorTypes from '../../errors/error-types';
import KoiflyError from '../../errors/error';
import normalizeError from '../../errors/normalize-error';
import Flight from '../../orm/models/flights';
import FlightGroup from '../../orm/models/flight-groups';
import Glider from '../../orm/models/gliders';
import GroupMember from '../../orm/models/group-members';
import Pilot from '../../orm/models/pilots';
import Site from '../../orm/models/sites';
import attachFlightListSummaries from '../helpers/flight-list-summaries';
import { normalizeTags } from '../../utils/tags';


const { Op } = Sequelize;
const FLIGHT_LIST_EXCLUDED_ATTRIBUTES = [
  'igc',
  'igcFileName',
  'xcResults',
  'terrainProfile',
  'notes',
  'shareTokenHash',
  'shareSelector'
];


function parseOptionalId(value) {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  const number = Number(value);
  if (!Number.isInteger(number) || number <= 0) {
    throw new KoiflyError(errorTypes.BAD_REQUEST);
  }
  return number;
}


function plainRecord(record) {
  return record && typeof record.get === 'function'
    ? record.get({ plain: true })
    : record;
}


function uniqueIds(records, field) {
  return [ ...new Set(
    (records || [])
      .map(record => record[field])
      .filter(value => value !== null && value !== undefined)
      .map(value => String(value))
  ) ].map(value => Number(value)).filter(value => Number.isInteger(value));
}


function mapSite(site) {
  if (!site) {
    return null;
  }
  return {
    id: site.id,
    name: site.name,
    location: site.location,
    lat: site.lat,
    lng: site.lng,
    launchAltitude: site.launchAltitude,
    launchType: site.launchType,
    remarks: site.remarks || '',
    tags: normalizeTags(site.tags),
    visibility: site.visibility || 'public'
  };
}


async function formatSharedFlights(rows, { groupIdsByFlight } = {}) {
  const plainFlights = (rows || []).map(plainRecord).filter(Boolean);
  if (!plainFlights.length) {
    return [];
  }

  const pilotIds = uniqueIds(plainFlights, 'pilotId');
  const siteIds = uniqueIds(plainFlights, 'siteId');
  const gliderIds = uniqueIds(plainFlights, 'gliderId');

  const [pilots, sites, gliders] = await Promise.all([
    pilotIds.length
      ? Pilot.findAll({
        where: { id: { [Op.in]: pilotIds } },
        attributes: ['id', 'userName', 'email']
      })
      : Promise.resolve([]),
    siteIds.length
      ? Site.findAll({
        where: { id: { [Op.in]: siteIds } },
        attributes: [
          'id',
          'name',
          'location',
          'lat',
          'lng',
          'launchAltitude',
          'launchType',
          'remarks',
          'tags',
          'visibility'
        ]
      })
      : Promise.resolve([]),
    gliderIds.length
      ? Glider.findAll({
        where: { id: { [Op.in]: gliderIds } },
        attributes: ['id', 'name']
      })
      : Promise.resolve([])
  ]);

  const pilotsById = {};
  (pilots || []).forEach(pilot => {
    const data = plainRecord(pilot);
    pilotsById[String(data.id)] = data;
  });
  const sitesById = {};
  (sites || []).forEach(site => {
    const data = plainRecord(site);
    sitesById[String(data.id)] = data;
  });
  const glidersById = {};
  (gliders || []).forEach(glider => {
    const data = plainRecord(glider);
    glidersById[String(data.id)] = data;
  });

  const summaries = plainFlights.map(flight => {
    const result = Object.assign({}, flight);
    const pilot = pilotsById[String(flight.pilotId)];
    const site = sitesById[String(flight.siteId)];
    const glider = glidersById[String(flight.gliderId)];

    delete result.igc;
    delete result.igcFileName;
    delete result.xcResults;
    delete result.terrainProfile;
    delete result.notes;
    delete result.shareTokenHash;
    delete result.shareSelector;
    delete result.gliderId;

    result.pilotName = pilot ? pilot.userName || pilot.email : null;
    result.siteName = site ? site.name : null;
    result.site = mapSite(site);
    result.gliderName = glider ? glider.name : null;
    result.visibility = flight.visibility || 'public';
    result.groupIds = groupIdsByFlight
      ? groupIdsByFlight[String(flight.id)] || []
      : [];
    return result;
  });

  return attachFlightListSummaries(summaries);
}


async function loadGroupScopeFlights(pilotId, requestedGroupId, requestedPilotId) {
  const memberships = await GroupMember.findAll({
    where: { pilotId },
    attributes: [ 'groupId' ]
  });
  let allowedGroupIds = (memberships || []).map(membership => Number(membership.groupId));

  if (requestedGroupId) {
    if (allowedGroupIds.indexOf(requestedGroupId) === -1) {
      return [];
    }
    allowedGroupIds = [ requestedGroupId ];
  }
  if (!allowedGroupIds.length) {
    return [];
  }

  const links = await FlightGroup.findAll({
    where: { groupId: { [Op.in]: allowedGroupIds } },
    attributes: ['flightId', 'groupId']
  });
  const groupIdsByFlight = {};
  (links || []).forEach(link => {
    const key = String(link.flightId);
    if (!groupIdsByFlight[key]) {
      groupIdsByFlight[key] = [];
    }
    const groupId = Number(link.groupId);
    if (groupIdsByFlight[key].indexOf(groupId) === -1) {
      groupIdsByFlight[key].push(groupId);
    }
  });

  const flightIds = Object.keys(groupIdsByFlight).map(value => Number(value));
  if (!flightIds.length) {
    return [];
  }

  const where = {
    id: { [Op.in]: flightIds },
    visibility: 'groups',
    see: true
  };
  if (requestedPilotId) {
    if (Number(requestedPilotId) === Number(pilotId)) {
      return [];
    }
    where.pilotId = requestedPilotId;
  } else {
    where.pilotId = { [Op.ne]: pilotId };
  }

  const rows = await Flight.findAll({
    where,
    attributes: { exclude: FLIGHT_LIST_EXCLUDED_ATTRIBUTES },
    order: [['date', 'DESC'], ['id', 'DESC']]
  });
  return formatSharedFlights(rows, { groupIdsByFlight });
}


async function loadPublicScopeFlights(pilotId, requestedPilotId) {
  const where = {
    visibility: 'public',
    see: true
  };
  if (requestedPilotId) {
    if (Number(requestedPilotId) === Number(pilotId)) {
      return [];
    }
    where.pilotId = requestedPilotId;
  } else {
    where.pilotId = { [Op.ne]: pilotId };
  }

  const rows = await Flight.findAll({
    where,
    attributes: { exclude: FLIGHT_LIST_EXCLUDED_ATTRIBUTES },
    order: [['date', 'DESC'], ['id', 'DESC']]
  });
  return formatSharedFlights(rows, {});
}


/**
 * Lazily loads flights shared with the current pilot through groups or public
 * visibility. Supports optional groupId/pilotId filters.
 * @param {object} request
 * @returns {Promise.<{flights: Array<object>}|{error: object}>}
 */
export default async function sharedFlightsHandler(request) {
  try {
    const pilotId = request.auth.credentials.userId;
    const query = request.query || {};
    const scope = query.scope;

    if (scope !== 'groups' && scope !== 'public') {
      throw new KoiflyError(errorTypes.BAD_REQUEST);
    }

    const requestedGroupId = parseOptionalId(query.groupId);
    const requestedPilotId = parseOptionalId(query.pilotId);

    const flights = scope === 'groups'
      ? await loadGroupScopeFlights(pilotId, requestedGroupId, requestedPilotId)
      : await loadPublicScopeFlights(pilotId, requestedPilotId);

    return { flights };
  } catch (error) {
    return { error: normalizeError(error) };
  }
}
