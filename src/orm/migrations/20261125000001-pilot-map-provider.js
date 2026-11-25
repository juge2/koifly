/* eslint-disable new-cap */
'use strict';

require('@babel/register');


module.exports = {
  up: async (queryInterface, Sequelize) => {
    const pilotsTable = await queryInterface.describeTable('pilots');

    if (!pilotsTable.mapProvider) {
      await queryInterface.addColumn('pilots', 'mapProvider', {
        type: Sequelize.STRING(50),
        allowNull: false,
        defaultValue: 'google'
      });
    }
  },

  down: async queryInterface => {
    const pilotsTable = await queryInterface.describeTable('pilots');

    if (pilotsTable.mapProvider) {
      await queryInterface.removeColumn('pilots', 'mapProvider');
    }
  }
};
