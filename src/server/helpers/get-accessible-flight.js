import Flight from '../../orm/models/flights';
import FlightGroup from '../../orm/models/flight-groups';
import GroupMember from '../../orm/models/group-members';
import KoiflyError from '../../errors/error';
import errorTypes from '../../errors/error-types';
import Sequelize from 'sequelize';
import { verifyAccessToken } from './access-tokens';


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
 * Verifies that a flight's public share token matches the supplied verifier.
 * @param {object} flight
 * @param {string} verifier
 * @param {string} [selector]
 * @returns {Promise.<boolean>}
 */
async function hasValidPublicShareToken(flight, verifier, selector) {
  if (getFlightVisibility(flight) !== 'public' || !verifier) {
    return false;
  }
  if (selector !== undefined && selector !== null &&
    String(selector) !== String(flight.shareSelector || '')
  ) {
    return false;
  }
  const isValid = await verifyAccessToken(verifier, flight.shareTokenHash);
  return Boolean(isValid);
}


/**
 * Finds a flight which the requesting pilot may access:
 * - the pilot owns the flight
 * - the flight is shared with a group the pilot belongs to
 * - the flight is public and the request carries a valid share verifier
 *
 * @param {number|null} pilotId
 * @param {number|string} flightId
 * @param {object} [options]
 * @param {Array<string>} [options.attributes] - columns to load (id/pilotId/visibility always added)
 * @param {string} [options.shareVerifier] - public share link verifier
 * @param {string} [options.shareSelector] - optional public share link selector to verify
 * @returns {Promise.<Object>} - the sequelize flight record
 * @throws {KoiflyError} - when the flight does not exist or is not visible
 */
export default function getAccessibleFlight(pilotId, flightId, options = {}) {
  const findOptions = { where: { id: flightId, see: true } };
  if (options.attributes) {
    const attributes = ['id', 'pilotId', 'visibility', ...options.attributes];
    if (options.shareVerifier) {
      attributes.push('shareSelector', 'shareTokenHash');
    }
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
        if (pilotId !== null && pilotId !== undefined) {
          return flight;
        }
        return hasValidPublicShareToken(
          flight,
          options.shareVerifier,
          options.shareSelector
        ).then(isValid => {
          if (!isValid) {
            throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
          }
          return flight;
        });
      }

      throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
    });
}


/**
 * Finds a public flight by its selector and verifier. Used by anonymous share
 * routes; there is no fallback to authenticated numeric flight IDs.
 * @param {string} selector
 * @param {string} verifier
 * @param {object} [options]
 * @param {Array<string>} [options.attributes] - columns to load (id/pilotId/visibility/shareSelector added)
 * @returns {Promise.<Object>} - the sequelize flight record
 * @throws {KoiflyError} - when the link is invalid, revoked or not public
 */
export async function getPublicSharedFlight(selector, verifier, options = {}) {
  if (!selector || !verifier) {
    throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
  }

  const findOptions = {
    where: {
      shareSelector: selector,
      visibility: 'public',
      see: true
    }
  };

  if (options.attributes) {
    const attributes = [
      'id',
      'pilotId',
      'visibility',
      'shareSelector',
      'shareTokenHash',
      ...options.attributes
    ];
    findOptions.attributes = [ ...new Set(attributes) ];
  }

  const flight = await Flight.findOne(findOptions);
  if (!flight) {
    throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
  }

  const isValid = await verifyAccessToken(verifier, flight.shareTokenHash);
  if (!isValid) {
    throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
  }

  // Never expose the stored hash to callers that load explicit attributes.
  if (flight && flight.dataValues) {
    delete flight.dataValues.shareTokenHash;
  }

  return flight;
}
