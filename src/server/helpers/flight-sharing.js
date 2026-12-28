import Sequelize from 'sequelize';
import errorTypes from '../../errors/error-types';
import KoiflyError from '../../errors/error';
import FlightGroup from '../../orm/models/flight-groups';
import GroupMember from '../../orm/models/group-members';


const { Op } = Sequelize;
export const FLIGHT_VISIBILITIES = ['me', 'groups', 'public'];


/**
 * Validates a flight visibility value.
 * @param {string|null|undefined} value
 * @param {string} [fallback]
 * @returns {string}
 */
export function normalizeFlightVisibility(value, fallback = 'me') {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }
  if (FLIGHT_VISIBILITIES.indexOf(value) === -1) {
    throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'Flight visibility is invalid');
  }
  return value;
}


/**
 * Normalizes and deduplicates a list of group ids.
 * @param {Array<number|string>} value
 * @returns {Array<number>}
 */
export function normalizeGroupIds(value) {
  if (value === undefined || value === null) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'Selected groups are invalid');
  }

  const result = [];
  value.forEach(item => {
    const id = Number(item);
    if (!Number.isInteger(id) || id <= 0) {
      throw new KoiflyError(errorTypes.VALIDATION_ERROR, 'Selected groups are invalid');
    }
    if (result.indexOf(id) === -1) {
      result.push(id);
    }
  });
  return result;
}


/**
 * Ensures the pilot is an active member of every selected group.
 * @param {number} pilotId
 * @param {Array<number>} groupIds
 * @returns {Promise}
 */
export async function validateGroupMemberships(pilotId, groupIds) {
  if (!groupIds || !groupIds.length) {
    throw new KoiflyError(
      errorTypes.VALIDATION_ERROR,
      'Select at least one group to share this flight with'
    );
  }

  const memberships = await GroupMember.findAll({
    where: {
      pilotId,
      groupId: { [Op.in]: groupIds }
    },
    attributes: [ 'groupId' ]
  });
  const memberGroupIds = new Set((memberships || []).map(membership => Number(membership.groupId)));
  const missing = groupIds.filter(groupId => !memberGroupIds.has(Number(groupId)));

  if (missing.length) {
    throw new KoiflyError(
      errorTypes.VALIDATION_ERROR,
      'You can only share a flight with groups you belong to'
    );
  }
}


/**
 * Returns the group ids linked to a flight.
 * @param {number|string} flightId
 * @param {object} [options]
 * @returns {Promise.<Array<number>>}
 */
export async function getFlightGroupIds(flightId, options = {}) {
  if (!flightId) {
    return [];
  }
  const links = await FlightGroup.findAll(Object.assign({
    where: { flightId },
    attributes: [ 'groupId' ]
  }, options.transaction ? { transaction: options.transaction } : {}));
  return (links || []).map(link => Number(link.groupId));
}


/**
 * Replaces the flight-to-group links for a flight. Passing an empty list
 * removes all group links.
 * @param {number|string} flightId
 * @param {Array<number>} groupIds
 * @param {object} [options]
 * @returns {Promise}
 */
export async function replaceFlightGroups(flightId, groupIds, options = {}) {
  const destroyOptions = { where: { flightId } };
  if (options.transaction) {
    destroyOptions.transaction = options.transaction;
  }
  await FlightGroup.destroy(destroyOptions);

  if (!groupIds || !groupIds.length) {
    return;
  }

  const rows = groupIds.map(groupId => ({ flightId, groupId }));
  const createOptions = options.transaction ? { transaction: options.transaction } : {};
  await FlightGroup.bulkCreate(rows, createOptions);
}


/**
 * Attaches `groupIds` arrays to plain flight records in one batch.
 * @param {Array<object>} flights
 * @returns {Promise.<Array<object>>}
 */
export async function attachGroupIdsToFlights(flights) {
  if (!Array.isArray(flights) || !flights.length) {
    return flights || [];
  }

  const visibleFlights = flights.filter(flight => (
    flight &&
    flight.see !== false &&
    flight.id !== undefined &&
    flight.id !== null
  ));
  if (!visibleFlights.length) {
    return flights;
  }

  const relevantFlights = visibleFlights.filter(flight => flight.visibility === 'groups');
  if (!relevantFlights.length) {
    visibleFlights.forEach(flight => {
      if (flight.groupIds === undefined) {
        flight.groupIds = [];
      }
    });
    return flights;
  }

  const flightIds = relevantFlights.map(flight => flight.id);
  const links = await FlightGroup.findAll({
    where: { flightId: { [Op.in]: flightIds } },
    attributes: ['flightId', 'groupId']
  });

  const groupsByFlight = {};
  (links || []).forEach(link => {
    const key = String(link.flightId);
    if (!groupsByFlight[key]) {
      groupsByFlight[key] = [];
    }
    groupsByFlight[key].push(Number(link.groupId));
  });

  visibleFlights.forEach(flight => {
    flight.groupIds = flight.visibility === 'groups'
      ? groupsByFlight[String(flight.id)] || []
      : (flight.groupIds || []);
  });
  return flights;
}
