/* eslint-disable no-console */
'use strict';

require('@babel/register');


function getTableName(table) {
  return typeof table === 'string' ? table : table.tableName;
}


module.exports = {
  up: async queryInterface => {
    const tables = await queryInterface.showAllTables();
    const tableNames = tables.map(getTableName);
    const hasOldTable = tableNames.indexOf('gliderRevisions') !== -1;
    const hasNewTable = tableNames.indexOf('gliderInspections') !== -1;

    if (hasOldTable && !hasNewTable) {
      await queryInterface.renameTable('gliderRevisions', 'gliderInspections');
      console.log('Renamed gliderRevisions table to gliderInspections.');
    }

    if (!hasOldTable && !hasNewTable) {
      return;
    }

    const inspectionsTable = await queryInterface.describeTable('gliderInspections');

    if (inspectionsTable.airtimeAtRevision && !inspectionsTable.airtimeAtInspection) {
      await queryInterface.renameColumn(
        'gliderInspections',
        'airtimeAtRevision',
        'airtimeAtInspection'
      );
      console.log('Renamed airtimeAtRevision column to airtimeAtInspection.');
    }

    const indexes = await queryInterface.showIndex('gliderInspections');
    const indexNames = indexes.map(index => index.name);

    if (indexNames.indexOf('gliderRevisionGliderId') !== -1) {
      await queryInterface.removeIndex('gliderInspections', 'gliderRevisionGliderId');
    }
    if (indexNames.indexOf('gliderRevisionGliderIdDate') !== -1) {
      await queryInterface.removeIndex('gliderInspections', 'gliderRevisionGliderIdDate');
    }

    if (indexNames.indexOf('gliderInspectionGliderId') === -1) {
      await queryInterface.addIndex('gliderInspections', [ 'gliderId' ], {
        name: 'gliderInspectionGliderId'
      });
    }
    if (indexNames.indexOf('gliderInspectionGliderIdDate') === -1) {
      await queryInterface.addIndex('gliderInspections', ['gliderId', 'date'], {
        name: 'gliderInspectionGliderIdDate'
      });
    }
  },

  down: async () => {}
};
