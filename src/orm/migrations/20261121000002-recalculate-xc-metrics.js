/* eslint-disable no-console */
'use strict';

require('@babel/register');

const BATCH_SIZE = 50;


/**
 * Calculates and stores XC metrics for every flight which has an IGC file.
 * Flights which already have stored results are skipped, so an interrupted
 * migration can be re-run without starting from the beginning.
 * @param {object} queryInterface
 * @returns {Promise}
 */
async function backfillXcMetrics(queryInterface) {
  const xcScoringService = require('../../services/xc-scoring-service').default;

  const sitesResult = await queryInterface.sequelize.query(
    'SELECT `id`, `launchType` FROM `sites`'
  );
  const launchTypesBySiteId = sitesResult[0].reduce((map, site) => {
    map[site.id] = site.launchType;
    return map;
  }, {});

  let offset = 0;
  let processed = 0;
  let skipped = 0;

  for (;;) {
    const flightsResult = await queryInterface.sequelize.query(
      'SELECT `id`, `siteId`, `igc`, `xcResults` FROM `flights` ' +
      'WHERE `igc` IS NOT NULL ORDER BY `id` LIMIT :limit OFFSET :offset',
      { replacements: { limit: BATCH_SIZE, offset } }
    );
    const flights = flightsResult[0];

    if (!flights.length) {
      break;
    }

    for (const flight of flights) {
      if (flight.xcResults) {
        skipped++;
        continue;
      }

      try {
        const metrics = xcScoringService.getMetricsForIgc(flight.igc, {
          launchType: launchTypesBySiteId[flight.siteId] || 'foot'
        });

        await queryInterface.bulkUpdate('flights', metrics, { id: flight.id });
        processed++;

        if (processed % 25 === 0) {
          console.log(`XC metrics calculated for ${processed} flights...`);
        }
      } catch (error) {
        console.error(`Unable to calculate XC metrics for flight ${flight.id}:`, error.message);
      }
    }

    offset += flights.length;
  }

  console.log(`XC metrics calculated for ${processed} flights (${skipped} already had results).`);
}


module.exports = {
  up: async queryInterface => {
    await backfillXcMetrics(queryInterface);
  },

  down: async () => {}
};
