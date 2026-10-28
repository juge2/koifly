/* eslint-disable no-console */
'use strict';

require('@babel/register');

const BATCH_SIZE = 100;


/**
 * Backfills the tow climb metric for flights on winch launch sites.
 * @param {object} queryInterface
 * @returns {Promise}
 */
async function backfillTowClimb(queryInterface) {
  const igcService = require('../../services/igc-service').default;

  const sitesResult = await queryInterface.sequelize.query(
    'SELECT `id`, `launchType` FROM `sites`'
  );

  const launchTypesBySiteId = sitesResult[0].reduce((map, site) => {
    map[site.id] = site.launchType;
    return map;
  }, {});

  let offset = 0;
  let processed = 0;

  for (;;) {
    const flightsResult = await queryInterface.sequelize.query(
      'SELECT `id`, `siteId`, `igc` FROM `flights` ' +
      'WHERE `igc` IS NOT NULL ORDER BY `id` LIMIT :limit OFFSET :offset',
      { replacements: { limit: BATCH_SIZE, offset } }
    );
    const flights = flightsResult[0];

    if (!flights.length) {
      break;
    }

    for (const flight of flights) {
      if (launchTypesBySiteId[flight.siteId] !== 'winch') {
        continue;
      }

      try {
        const { flightPoints } = igcService.getIgcTrackDetails(flight.igc, 'meters');
        const towClimb = igcService.getTowClimb(flightPoints);

        await queryInterface.bulkUpdate('flights', { towClimb }, { id: flight.id });
        processed++;
      } catch (error) {
        console.error(`Unable to calculate tow climb for flight ${flight.id}:`, error.message);
      }
    }

    offset += flights.length;
  }

  console.log(`Tow climb backfilled for ${processed} flights.`);
}


module.exports = {
  up: async (queryInterface, Sequelize) => {
    const flightsTable = await queryInterface.describeTable('flights');

    if (!flightsTable.towClimb) {
      await queryInterface.addColumn('flights', 'towClimb', {
        type: Sequelize.FLOAT,
        allowNull: true,
        defaultValue: null,
        comment: 'Altitude gained during winch tow (meters)'
      });
    }

    await backfillTowClimb(queryInterface);
  },

  down: async queryInterface => {
    const flightsTable = await queryInterface.describeTable('flights');

    if (flightsTable.towClimb) {
      await queryInterface.removeColumn('flights', 'towClimb');
    }
  }
};
