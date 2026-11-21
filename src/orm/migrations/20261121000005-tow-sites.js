/* eslint-disable no-console */
'use strict';

require('@babel/register');

const TOWING_SITE_IDS = [77, 105];


/**
 * Marks historically misclassified towing sites as winch sites and
 * recalculates all launch-dependent metrics and XC scores for their flights.
 * @param {object} queryInterface
 * @returns {Promise}
 */
async function migrateTowingSites(queryInterface) {
  const recalculateSiteFlights = require('../../server/helpers/recalculate-site-flights').default;

  await queryInterface.bulkUpdate('sites', {
    launchType: 'winch'
  }, {
    id: TOWING_SITE_IDS
  });

  for (const siteId of TOWING_SITE_IDS) {
    const processed = await recalculateSiteFlights(siteId);
    console.log(`Recalculated ${processed} flights for towing site ${siteId}.`);
  }
}


module.exports = {
  up: async queryInterface => {
    await migrateTowingSites(queryInterface);
  },

  down: async () => {}
};
