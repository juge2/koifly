import Media from '../../orm/models/media';
import Flight from '../../orm/models/flights';
import getAccessibleFlight from './get-accessible-flight';
import errorTypes from '../../errors/error-types';
import KoiflyError from '../../errors/error';
import { getMediaStorage } from '../media/storage-manager';


/**
 * Forces a flight's updatedAt to change so incremental client loads include
 * its recomputed media/notes list summary.
 * @param {number|object} flightOrId - flight id or sequelize instance
 * @returns {Promise}
 */
export function touchFlight(flightOrId) {
  const flightId = flightOrId && typeof flightOrId === 'object'
    ? flightOrId.id
    : flightOrId;
  const knownDate = flightOrId && typeof flightOrId === 'object'
    ? flightOrId.date
    : undefined;
  const findFlight = knownDate !== undefined
    ? Promise.resolve({ id: flightId, date: knownDate })
    : Flight.findByPk(flightId, { attributes: ['id', 'date'] });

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
 * @param {object} [options]
 * @returns {Promise.<object>}
 */
export function getOwnedFlight(pilotId, flightId, options = {}) {
  const attributes = options.attributes || ['id', 'pilotId'];
  return getAccessibleFlight(pilotId, flightId, { attributes }).then(flight => {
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
      return getAccessibleFlight(pilotId, media.flightId, {
        attributes: ['id', 'pilotId']
      }).then(() => media);
    });
}


/**
 * Removes a deleted media id from all note attachment lists of its flight.
 * @param {number} flightId
 * @param {number|string} mediaId
 * @returns {Promise.<object|null>} - updated plain flight notes when changed
 */
export function removeMediaFromFlightNotes(flightId, mediaId) {
  return Flight.findByPk(flightId, { attributes: ['id', 'notes'] }).then(flight => {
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
    return Flight
      .update(
        { notes: nextNotes },
        { where: { id: flight.id }, validate: false }
      )
      .then(() => nextNotes);
  });
}

/**
 * Soft-deletes all media attached to a deleted flight inside an optional
 * transaction and returns the uploaded records so files can be removed after
 * the database transaction commits.
 * @param {number|string} flightId
 * @param {object} [options]
 * @param {object} [options.transaction]
 * @returns {Promise.<Array<object>>}
 */
export function deleteMediaForFlight(flightId, { transaction } = {}) {
  return Media
    .findAll({
      where: { flightId, see: true },
      attributes: ['id', 'source', 'storageId', 'storageKey'],
      transaction
    })
    .then(records => {
      if (!records.length) {
        return records;
      }
      return Media
        .update({ see: false }, {
          where: { flightId, see: true },
          transaction,
          validate: false
        })
        .then(() => records);
    });
}


/**
 * Removes stored files for soft-deleted media records. Failures are left for
 * the orphan-media cleanup tool to retry.
 * @param {Array<object>} records
 * @returns {Promise}
 */
export function deleteMediaFiles(records) {
  const uploaded = (records || []).filter(record => (
    record &&
    record.source === 'upload' &&
    record.storageId &&
    record.storageKey
  ));

  return uploaded.reduce((promise, record) => {
    return promise
      .then(() => getMediaStorage(record.storageId))
      .then(storage => storage.delete(record.storageKey))
      .then(() => Media.update(
        { storageId: null, storageKey: null },
        { where: { id: record.id }, validate: false, silent: true }
      ))
      .catch(() => {});
  }, Promise.resolve());
}
