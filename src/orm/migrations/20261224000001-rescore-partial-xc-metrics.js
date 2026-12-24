/* eslint-disable no-console */
'use strict';

require('@babel/register');

const BATCH_SIZE = 50;
const PARTIAL_RESULT_PATTERN = '%Time limit reached before%';


/**
 * Recalculates XC metrics for flights whose previous scoring ran out of time
 * before one of the profiles was scored (which stored a false zero). The
 * updated scorer stores null for unscored profiles instead.
 * @param {object} queryInterface
 * @returns {Promise}
 */
async function rescorePartialXcMetrics(queryInterface) {
  const xcScoringService = require('../../services/xc-scoring-service').default;

  const sitesResult = await queryInterface.sequelize.query(
    'SELECT `id`, `launchType` FROM `sites`'
  );
  const launchTypesBySiteId = sitesResult[0].reduce((map, site) => {
    map[site.id] = site.launchType;
    return map;
  }, {});

  let lastId = 0;
  let processed = 0;

  for (;;) {
    const flightsResult = await queryInterface.sequelize.query(
      'SELECT `id`, `siteId`, `igc` FROM `flights` ' +
      'WHERE `id` > :lastId AND `igc` IS NOT NULL AND `xcResults` LIKE :pattern ' +
      'ORDER BY `id` LIMIT :limit',
      {
        replacements: {
          lastId,
          pattern: PARTIAL_RESULT_PATTERN,
          limit: BATCH_SIZE
        }
      }
    );
    const flights = flightsResult[0];

    if (!flights.length) {
      break;
    }

    for (const flight of flights) {
      lastId = flight.id;

      try {
        const metrics = xcScoringService.getMetricsForIgc(flight.igc, {
          launchType: launchTypesBySiteId[flight.siteId] || 'foot'
        });

        await queryInterface.bulkUpdate('flights', metrics, { id: flight.id });
        processed++;

        if (processed % 25 === 0) {
          console.log(`Partial XC metrics rescored for ${processed} flights...`);
        }
      } catch (error) {
        console.error(`Unable to rescore XC metrics for flight ${flight.id}:`, error.message);
      }
    }
  }

  console.log(`Partial XC metrics rescored for ${processed} flights.`);
}


module.exports = {
  up: async queryInterface => {
    await rescorePartialXcMetrics(queryInterface);
  },

  down: async () => {}
};
