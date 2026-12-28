/* eslint-disable no-console */
'use strict';

require('@babel/register');

const BATCH_SIZE = 100;

async function recalculateIgcAltitudes(queryInterface) {
  const igcService = require('../../services/igc-service').default;
  let offset = 0;
  let processed = 0;

  for (;;) {
    const flightsResult = await queryInterface.sequelize.query(
      'SELECT `id`, `igc` FROM `flights` ' +
      'WHERE `igc` IS NOT NULL AND `igc` <> \'\' ORDER BY `id` LIMIT :limit OFFSET :offset',
      { replacements: { limit: BATCH_SIZE, offset } }
    );
    const flights = flightsResult[0];

    if (!flights.length) {
      break;
    }

    for (const flight of flights) {
      try {
        const { maxAltitude, minAltitude } = igcService.getIgcTrackDetails(flight.igc, 'meters');
        await queryInterface.bulkUpdate('flights', {
          altitude: maxAltitude,
          maxAltitude,
          minAltitude
        }, { id: flight.id });
        processed++;
      } catch (error) {
        console.error(`Unable to recalculate IGC altitudes for flight ${flight.id}:`, error.message);
      }
    }

    offset += flights.length;
  }

  console.log(`IGC altitudes recalculated for ${processed} flights.`);
}

module.exports = {
  up: async queryInterface => {
    await recalculateIgcAltitudes(queryInterface);
  },

  down: async () => {}
};
