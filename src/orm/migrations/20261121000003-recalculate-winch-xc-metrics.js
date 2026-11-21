/* eslint-disable no-console */
'use strict';

require('@babel/register');

const BATCH_SIZE = 50;


/**
 * Recalculates XC metrics for winch-launched flights. The initial tow must not
 * be scored, so these flights are scored starting from the tow release point.
 * @param {object} queryInterface
 * @returns {Promise}
 */
async function recalculateWinchXcMetrics(queryInterface) {
  const xcScoringService = require('../../services/xc-scoring-service').default;

  let offset = 0;
  let processed = 0;

  for (;;) {
    const flightsResult = await queryInterface.sequelize.query(
      'SELECT f.`id`, f.`igc` FROM `flights` f ' +
      'JOIN `sites` s ON s.`id` = f.`siteId` ' +
      "WHERE s.`launchType` = 'winch' AND f.`igc` IS NOT NULL " +
      'ORDER BY f.`id` LIMIT :limit OFFSET :offset',
      { replacements: { limit: BATCH_SIZE, offset } }
    );
    const flights = flightsResult[0];

    if (!flights.length) {
      break;
    }

    for (const flight of flights) {
      try {
        const metrics = xcScoringService.getMetricsForIgc(flight.igc, {
          launchType: 'winch'
        });

        await queryInterface.bulkUpdate('flights', metrics, { id: flight.id });
        processed++;

        if (processed % 25 === 0) {
          console.log(`Tow-aware XC metrics calculated for ${processed} flights...`);
        }
      } catch (error) {
        console.error(`Unable to calculate XC metrics for flight ${flight.id}:`, error.message);
      }
    }

    offset += flights.length;
  }

  console.log(`Tow-aware XC metrics calculated for ${processed} winch flights.`);
}


module.exports = {
  up: async queryInterface => {
    await recalculateWinchXcMetrics(queryInterface);
  },

  down: async () => {}
};
