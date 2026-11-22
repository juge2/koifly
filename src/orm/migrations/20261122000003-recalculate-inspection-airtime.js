/* eslint-disable no-console */
'use strict';

require('@babel/register');


/**
 * Recalculates the airtime snapshot for existing inspections using the
 * inspection date and the glider owner's flights up to that date.
 * @param {object} queryInterface
 * @returns {Promise}
 */
async function recalculateInspectionAirtime(queryInterface) {
  await queryInterface.sequelize.query(
    'UPDATE `gliderInspections` gi ' +
    'JOIN `gliders` g ON g.`id` = gi.`gliderId` ' +
    'SET gi.`airtimeAtInspection` = g.`initialAirtime` + (' +
    '  SELECT COALESCE(SUM(f.`airtime`), 0) FROM `flights` f ' +
    '  WHERE f.`gliderId` = gi.`gliderId` ' +
    '    AND f.`pilotId` = g.`pilotId` ' +
    '    AND f.`see` = 1 ' +
    '    AND f.`date` <= gi.`date`' +
    ')'
  );

  console.log('Inspection airtime snapshots recalculated.');
}


module.exports = {
  up: async queryInterface => {
    await recalculateInspectionAirtime(queryInterface);
  },

  down: async () => {}
};
