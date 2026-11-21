/* eslint-disable no-console */
'use strict';

require('@babel/register');

const BATCH_SIZE = 100;


/**
 * Calculates the time from launch to tow release for winch flights.
 * @param {object} queryInterface
 * @returns {Promise}
 */
async function backfillTowTime(queryInterface) {
  const igcService = require('../../services/igc-service').default;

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
        const { flightPoints } = igcService.getIgcTrackDetails(flight.igc, 'meters');
        const releaseIndex = igcService.findTowReleaseIndex(flightPoints);
        const towTime = releaseIndex > 0
          ? flightPoints[releaseIndex].airtimeInSeconds - flightPoints[0].airtimeInSeconds
          : null;

        await queryInterface.bulkUpdate('flights', { towTime }, { id: flight.id });
        processed++;
      } catch (error) {
        console.error(`Unable to calculate tow time for flight ${flight.id}:`, error.message);
      }
    }

    offset += flights.length;
  }

  console.log(`Tow time calculated for ${processed} winch flights.`);
}


module.exports = {
  up: async (queryInterface, Sequelize) => {
    const flightsTable = await queryInterface.describeTable('flights');

    if (!flightsTable.towTime) {
      await queryInterface.addColumn('flights', 'towTime', {
        type: Sequelize.INTEGER,
        allowNull: true,
        defaultValue: null,
        comment: 'Time from launch to tow release (seconds)'
      });
    }

    await backfillTowTime(queryInterface);
  },

  down: async queryInterface => {
    const flightsTable = await queryInterface.describeTable('flights');

    if (flightsTable.towTime) {
      await queryInterface.removeColumn('flights', 'towTime');
    }
  }
};
