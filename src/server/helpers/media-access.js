import Media from '../../orm/models/media';
import Flight from '../../orm/models/flights';
import getAccessibleFlight from './get-accessible-flight';
import errorTypes from '../../errors/error-types';
import KoiflyError from '../../errors/error';


/**
 * Forces a flight's updatedAt to change so incremental client loads include
 * its recomputed media/notes list summary.
 * @param {number|object} flightOrId - flight id or sequelize instance
 * @returns {Promise}
 */
export function touchFlight(flightOrId) {
  const findFlight = flightOrId && typeof flightOrId === 'object'
    ? Promise.resolve(flightOrId)
    : Flight.findByPk(flightOrId);

  return findFlight.then(flight => {
    if (!flight) {
      return null;
    }
    // Sequelize ignores an explicit updatedAt value, so write an existing
    // field to force the timestamp to change.
    return Flight.update(
      { date: flight.date },
      { where: { id: flight.id }, validate: false }
    );
  });
}


/**
 * Returns a flight only when the requesting pilot owns it (for mutations).
 * @param {number} pilotId
 * @param {number|string} flightId
 * @returns {Promise.<object>}
 */
export function getOwnedFlight(pilotId, flightId) {
  return getAccessibleFlight(pilotId, flightId).then(flight => {
    if (Number(flight.pilotId) !== Number(pilotId)) {
      throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
    }
    return flight;
  });
}


export function getOwnedMedia(pilotId, mediaId) {
  return Media
    .findOne({ where: { id: mediaId, pilotId: pilotId, see: true } })
    .then(media => {
      if (!media) {
        throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
      }
      return media;
    });
}


export function getAccessibleMedia(pilotId, mediaId) {
  return Media
    .findOne({ where: { id: mediaId, see: true } })
    .then(media => {
      if (!media) {
        throw new KoiflyError(errorTypes.RECORD_NOT_FOUND);
      }
      return getAccessibleFlight(pilotId, media.flightId).then(() => media);
    });
}


/**
 * Removes a deleted media id from all note attachment lists of its flight.
 * @param {number} flightId
 * @param {number|string} mediaId
 * @returns {Promise.<object|null>} - updated plain flight notes when changed
 */
export function removeMediaFromFlightNotes(flightId, mediaId) {
  return Flight.findByPk(flightId).then(flight => {
    if (!flight) {
      return null;
    }
    const rawNotes = flight.get('notes');
    if (!rawNotes) {
      return null;
    }

    let notes;
    if (typeof rawNotes === 'string') {
      try {
        notes = JSON.parse(rawNotes);
      } catch (error) {
        return null;
      }
    } else {
      notes = rawNotes;
    }

    const sections = Array.isArray(notes) ? notes : notes && notes.sections;
    if (!Array.isArray(sections)) {
      return null;
    }

    const targetId = String(mediaId);
    let changed = false;
    const nextSections = sections.map(section => {
      if (!section || !Array.isArray(section.attachments)) {
        return section;
      }
      const attachments = section.attachments.filter(attachment => {
        const isMatch = typeof attachment === 'string' && attachment === targetId;
        if (isMatch) {
          changed = true;
        }
        return !isMatch;
      });
      if (attachments.length === section.attachments.length) {
        return section;
      }
      return Object.assign({}, section, { attachments });
    });

    if (!changed) {
      return null;
    }

    const nextNotes = {
      version: notes && notes.version ? notes.version : 1,
      sections: nextSections
    };
    return flight.update({ notes: nextNotes }).then(() => nextNotes);
  });
}
