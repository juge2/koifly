'use strict';


async function hasIndex(queryInterface, table, name) {
  const indexes = await queryInterface.showIndex(table);
  return indexes.some(index => index.name === name);
}


async function hasTable(queryInterface, table) {
  const tables = await queryInterface.showAllTables();
  return tables.some(item => (
    (typeof item === 'string' ? item : item.tableName) === table
  ));
}


module.exports = {
  up: async (queryInterface, Sequelize) => {
    if (!await hasIndex(queryInterface, 'flights', 'flightPilotIdUpdatedAt')) {
      await queryInterface.addIndex('flights', ['pilotId', 'updatedAt'], {
        name: 'flightPilotIdUpdatedAt'
      });
    }

    const hasMediaTable = await hasTable(queryInterface, 'media');
    if (hasMediaTable) {
      const mediaTable = await queryInterface.describeTable('media');
      for (const column of ['gpsLat', 'gpsLng', 'gpsAltitude']) {
        if (mediaTable[column]) {
          await queryInterface.changeColumn('media', column, {
            type: Sequelize.DOUBLE,
            allowNull: true,
            defaultValue: null
          });
        }
      }

      // Release quota and hide media rows left behind by deleted flights.
      await queryInterface.sequelize.query(
        'UPDATE `media` m LEFT JOIN `flights` f ON f.`id` = m.`flightId` ' +
        'SET m.`see` = false, m.`updatedAt` = NOW() ' +
        'WHERE m.`see` = true AND (f.`id` IS NULL OR f.`see` = false)'
      );
    }
  },

  down: async (queryInterface, Sequelize) => {
    if (await hasIndex(queryInterface, 'flights', 'flightPilotIdUpdatedAt')) {
      await queryInterface.removeIndex('flights', 'flightPilotIdUpdatedAt');
    }

    if (await hasTable(queryInterface, 'media')) {
      const mediaTable = await queryInterface.describeTable('media');
      for (const column of ['gpsLat', 'gpsLng', 'gpsAltitude']) {
        if (mediaTable[column]) {
          await queryInterface.changeColumn('media', column, {
            type: Sequelize.FLOAT,
            allowNull: true,
            defaultValue: null
          });
        }
      }
    }
  }
};
