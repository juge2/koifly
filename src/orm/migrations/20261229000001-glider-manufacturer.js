/* eslint-disable new-cap */
'use strict';


module.exports = {
  up: async (queryInterface, Sequelize) => {
    const glidersTable = await queryInterface.describeTable('gliders');

    if (!glidersTable.manufacturer) {
      await queryInterface.addColumn('gliders', 'manufacturer', {
        type: Sequelize.STRING(100),
        allowNull: true,
        defaultValue: null
      });
    }
  },

  down: async queryInterface => {
    const glidersTable = await queryInterface.describeTable('gliders');

    if (glidersTable.manufacturer) {
      await queryInterface.removeColumn('gliders', 'manufacturer');
    }
  }
};
