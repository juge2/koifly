import Flight from '../../orm/models/flights';
import FlightGroup from '../../orm/models/flight-groups';
import GroupMember from '../../orm/models/group-members';
import KoiflyError from '../../errors/error';
import errorTypes from '../../errors/error-types';
import Sequelize from 'sequelize';


const { Op } = Sequelize;


function getFlightVisibility(flight) {
  return flight.visibility || 'me';
}


/**
 * Checks whether a pilot belongs to at least one group a flight is shared with.
 * @param {number} pilotId
 * @param {number} flightId
 * @returns {Promise.<boolean>}
 */
async function isGroupMemberForFlight(pilotId, flightId) {
  if (!pilotId) {
    return false;
  }

  const memberships = await GroupMember.findAll({
    where: { pilotId },
    attributes: [ 'groupId' ]
  });

  if (!memberships || !memberships.length) {
    return false;
  }

  const groupIds = memberships
    .map(membership => membership.groupId)
    .filter(groupId => groupId !== null && groupId !== undefined);

  if (!groupIds.length) {
    return false;
  }

  const link = await FlightGroup.findOne({
    where: {
      flightId,
      groupId: { [Op.in]: groupIds }
    },
    attributes: [ 'id' ]
  });

  return Boolean(link);
}


/**
 * Finds a flight which the requesting pilot may access:
 * - the pilot owns the flight
 * - the flight is shared with a group the pilot belongs to
 * - the flight is public (including for anonymous visitors)
 *
 * @param {number|null} pilotId
 * @param {number|string} flightId
 * @param {object} [options]
 * @param {Array<string>} [options.attributes] - columns to load (id/pilotId/visibility always added)
 * @returns {Promise.<Object>} - the sequelize flight record
 * @throws {KoiflyError} - when the flight does not exist or is not visible
 */
export default function getAccessibleFlight(pilotId, flightId, options = {}) {
  const findOptions = { where: { id: flightId, see: true } };
  if (options.attributes) {
    const attributes = ['id', 'pilotId', 'visibility', ...options.attributes];
    findOptions.attributes = [ ...new Set(attributes) ];
  }

  return Flight
    .findOne(findOptions)
    .then(flight => {
      if (!flight) {
        throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
      }

      if (pilotId !== null && pilotId !== undefined &&
        Number(flight.pilotId) === Number(pilotId)
      ) {
        return flight;
      }

      const visibility = getFlightVisibility(flight);

      if (visibility === 'groups') {
        return isGroupMemberForFlight(pilotId, flight.id)
          .then(isMember => {
            if (!isMember) {
              throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
            }
            return flight;
          });
      }

      if (visibility === 'public') {
        return flight;
      }

      throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
    });
}
