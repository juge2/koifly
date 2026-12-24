import Sequelize from 'sequelize';
import Flight from '../../orm/models/flights';
import Media from '../../orm/models/media';
import { getNotesListSummary } from '../../utils/flight-notes';
import { getMediaListSummary } from '../../utils/media';


/**
 * Attaches list summary fields for media and notes to plain flight records.
 * Exported for testing.
 * @param {Array<object>} flights
 * @param {Array<object>} mediaRecords
 * @param {Array<object>} flightRecords
 * @returns {Array<object>} flights
 */
export function applyFlightListSummaries(flights, mediaRecords, flightRecords) {
  const mediaByFlightId = {};
  (mediaRecords || []).forEach(record => {
    if (!record) {
      return;
    }
    const key = String(record.flightId);
    if (!mediaByFlightId[key]) {
      mediaByFlightId[key] = [];
    }
    mediaByFlightId[key].push(record);
  });

  const notesByFlightId = {};
  (flightRecords || []).forEach(record => {
    if (!record) {
      return;
    }
    notesByFlightId[String(record.id)] = getNotesListSummary(record.notes);
  });

  (flights || []).forEach(flight => {
    if (!flight || flight.see === false) {
      return;
    }
    const key = String(flight.id);
    const mediaSummary = getMediaListSummary(mediaByFlightId[key]);
    const notesSummary = notesByFlightId[key] || getNotesListSummary(null);

    flight.mediaCount = mediaSummary.mediaCount;
    flight.mediaSize = mediaSummary.mediaSize;
    flight.mediaCaptions = mediaSummary.mediaCaptions;
    flight.mediaCaptionsList = mediaSummary.mediaCaptionsList;
    flight.noteCount = notesSummary.noteCount;
    flight.noteTitles = notesSummary.noteTitles;
    flight.notesText = notesSummary.notesText;
    flight.noteTitlesList = notesSummary.noteTitlesList;
    flight.noteTextsList = notesSummary.noteTextsList;
  });

  return flights;
}


/**
 * Adds media/notes summary fields to all visible flights in one batch.
 * @param {Array<object>} flights
 * @returns {Promise<Array<object>>}
 */
export default function attachFlightListSummaries(flights) {
  const list = (flights || []).filter(flight => (
    flight &&
    flight.see !== false &&
    flight.id !== undefined &&
    flight.id !== null
  ));

  if (!list.length) {
    return Promise.resolve(flights || []);
  }

  const flightIds = list.map(flight => flight.id);

  return Promise.all([
    Media.findAll({
      where: {
        flightId: { [Sequelize.Op.in]: flightIds },
        see: true
      },
      attributes: ['flightId', 'caption', 'sizeBytes'],
      order: [['createdAt', 'ASC'], ['id', 'ASC']],
      raw: true
    }),
    Flight.findAll({
      where: { id: { [Sequelize.Op.in]: flightIds } },
      attributes: ['id', 'notes'],
      raw: true
    })
  ]).then(([mediaRecords, flightRecords]) => (
    applyFlightListSummaries(flights, mediaRecords, flightRecords)
  ));
}
