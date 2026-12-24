import Buddy from '../../orm/models/buddies';
import Flight from '../../orm/models/flights';
import KoiflyError from '../../errors/error';
import errorTypes from '../../errors/error-types';
import Sequelize from 'sequelize';


/**
 * Checks whether two pilots have an accepted buddy relation in either direction.
 * @param {number} pilotId
 * @param {number} otherPilotId
 * @returns {Promise.<Buddy|null>} - the accepted buddy record or null
 */
function getAcceptedBuddy(pilotId, otherPilotId) {
  return Buddy.findOne({
    where: {
      status: 'accepted',
      [Sequelize.Op.or]: [
        { requesterId: pilotId, addresseeId: otherPilotId },
        { requesterId: otherPilotId, addresseeId: pilotId }
      ]
    }
  });
}


/**
 * Finds a flight which the requesting pilot owns or for which there is an
 * accepted buddy relation.
 * @param {number} pilotId
 * @param {number|string} flightId
 * @param {object} [options]
 * @param {Array<string>} [options.attributes] - columns to load (id/pilotId always added)
 * @returns {Promise.<Object>} - the sequelize flight record
 * @throws {KoiflyError} - when the flight does not exist or is not visible to the pilot
 */
export default function getAccessibleFlight(pilotId, flightId, options = {}) {
  const findOptions = { where: { id: flightId, see: true } };
  if (options.attributes) {
    findOptions.attributes = [ ...new Set(['id', 'pilotId', ...options.attributes]) ];
  }

  return Flight
    .findOne(findOptions)
    .then(flight => {
      if (!flight) {
        throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
      }

      if (flight.pilotId === pilotId) {
        return flight;
      }

      return getAcceptedBuddy(pilotId, flight.pilotId)
        .then(buddy => {
          if (!buddy) {
            throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
          }
          return flight;
        });
    });
}
