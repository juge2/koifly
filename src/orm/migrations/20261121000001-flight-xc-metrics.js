/* eslint-disable new-cap */
'use strict';

require('@babel/register');


async function addColumnIfMissing(queryInterface, Sequelize, tableInfo, table, column, definition) {
  if (!tableInfo[column]) {
    await queryInterface.addColumn(table, column, definition);
  }
}


module.exports = {
  up: async (queryInterface, Sequelize) => {
    const flightsTable = await queryInterface.describeTable('flights');

    await addColumnIfMissing(queryInterface, Sequelize, flightsTable, 'flights', 'xcDistance', {
      type: Sequelize.FLOAT,
      allowNull: true,
      defaultValue: null,
      comment: 'XContest scoring distance (meters)'
    });

    await addColumnIfMissing(queryInterface, Sequelize, flightsTable, 'flights', 'xcCategory', {
      type: Sequelize.STRING(50),
      allowNull: true,
      defaultValue: null,
      comment: 'XContest winning category name'
    });

    await addColumnIfMissing(queryInterface, Sequelize, flightsTable, 'flights', 'xcScoreXcontest', {
      type: Sequelize.FLOAT,
      allowNull: true,
      defaultValue: null,
      comment: 'XContest World score (points)'
    });

    await addColumnIfMissing(queryInterface, Sequelize, flightsTable, 'flights', 'xcScoreDhvxc', {
      type: Sequelize.FLOAT,
      allowNull: true,
      defaultValue: null,
      comment: 'DHV-XC score (points)'
    });

    await addColumnIfMissing(queryInterface, Sequelize, flightsTable, 'flights', 'xcScoreOlcphg', {
      type: Sequelize.FLOAT,
      allowNull: true,
      defaultValue: null,
      comment: 'OLC-PHG score (points)'
    });

    await addColumnIfMissing(queryInterface, Sequelize, flightsTable, 'flights', 'xcScoreFfvl', {
      type: Sequelize.FLOAT,
      allowNull: true,
      defaultValue: null,
      comment: 'FFVL CFD score (points)'
    });

    await addColumnIfMissing(queryInterface, Sequelize, flightsTable, 'flights', 'xcResults', {
      type: Sequelize.TEXT,
      allowNull: true,
      defaultValue: null,
      comment: 'JSON with XC score details and optimized routes'
    });
  },

  down: async queryInterface => {
    const flightsTable = await queryInterface.describeTable('flights');

    for (const column of ['xcResults', 'xcScoreFfvl', 'xcScoreOlcphg', 'xcScoreDhvxc', 'xcScoreXcontest', 'xcCategory', 'xcDistance']) {
      if (flightsTable[column]) {
        await queryInterface.removeColumn('flights', column);
      }
    }
  }
};
