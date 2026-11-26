'use strict';


/**
 * Adds a cached terrain profile to flights. Profiles are computed lazily when
 * a flight is opened, so this migration doesn't call any elevation service.
 */
module.exports = {
  up: async (queryInterface, Sequelize) => {
    const flightsTable = await queryInterface.describeTable('flights');

    if (!flightsTable.terrainProfile) {
      await queryInterface.addColumn('flights', 'terrainProfile', {
        type: Sequelize.JSON,
        allowNull: true,
        defaultValue: null,
        comment: 'Terrain elevation samples along the flight track'
      });
    }
  },

  down: async queryInterface => {
    const flightsTable = await queryInterface.describeTable('flights');

    if (flightsTable.terrainProfile) {
      await queryInterface.removeColumn('flights', 'terrainProfile');
    }
  }
};
