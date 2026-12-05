'use strict';


/**
 * Adds free-form tags to flights, sites and gliders, plus the pilot setting
 * that controls whether tags are shared with other pilots.
 */
module.exports = {
  up: async (queryInterface, Sequelize) => {
    const flightsTable = await queryInterface.describeTable('flights');
    const sitesTable = await queryInterface.describeTable('sites');
    const glidersTable = await queryInterface.describeTable('gliders');
    const pilotsTable = await queryInterface.describeTable('pilots');

    if (!flightsTable.tags) {
      await queryInterface.addColumn('flights', 'tags', {
        type: Sequelize.JSON,
        allowNull: true,
        defaultValue: null,
        comment: 'Pilot-defined tags (JSON array of strings)'
      });
    }

    if (!sitesTable.tags) {
      await queryInterface.addColumn('sites', 'tags', {
        type: Sequelize.JSON,
        allowNull: true,
        defaultValue: null,
        comment: 'Pilot-defined tags (JSON array of strings)'
      });
    }

    if (!glidersTable.tags) {
      await queryInterface.addColumn('gliders', 'tags', {
        type: Sequelize.JSON,
        allowNull: true,
        defaultValue: null,
        comment: 'Pilot-defined tags (JSON array of strings)'
      });
    }

    if (!pilotsTable.tagScope) {
      await queryInterface.addColumn('pilots', 'tagScope', {
        type: Sequelize.ENUM('global', 'personal'), // eslint-disable-line new-cap
        allowNull: false,
        defaultValue: 'global'
      });
    }
  },

  down: async queryInterface => {
    const flightsTable = await queryInterface.describeTable('flights');
    const sitesTable = await queryInterface.describeTable('sites');
    const glidersTable = await queryInterface.describeTable('gliders');
    const pilotsTable = await queryInterface.describeTable('pilots');

    if (flightsTable.tags) {
      await queryInterface.removeColumn('flights', 'tags');
    }
    if (sitesTable.tags) {
      await queryInterface.removeColumn('sites', 'tags');
    }
    if (glidersTable.tags) {
      await queryInterface.removeColumn('gliders', 'tags');
    }
    if (pilotsTable.tagScope) {
      await queryInterface.removeColumn('pilots', 'tagScope');
    }
  }
};
