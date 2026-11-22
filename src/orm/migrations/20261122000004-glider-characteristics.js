/* eslint-disable new-cap */
'use strict';

require('@babel/register');


module.exports = {
  up: async (queryInterface, Sequelize) => {
    const glidersTable = await queryInterface.describeTable('gliders');

    if (!glidersTable.size) {
      await queryInterface.addColumn('gliders', 'size', {
        type: Sequelize.STRING(50),
        allowNull: true,
        defaultValue: null
      });
    }

    if (!glidersTable.enClass) {
      await queryInterface.addColumn('gliders', 'enClass', {
        type: Sequelize.ENUM('A', 'B', 'C', 'D', 'CCC'),
        allowNull: true,
        defaultValue: null
      });
    }

    if (!glidersTable.gliderType) {
      await queryInterface.addColumn('gliders', 'gliderType', {
        type: Sequelize.STRING(100),
        allowNull: true,
        defaultValue: null
      });
    }

    if (!glidersTable.buyDate) {
      await queryInterface.addColumn('gliders', 'buyDate', {
        type: Sequelize.DATEONLY,
        allowNull: true,
        defaultValue: null
      });
    }

    if (!glidersTable.manufactureDate) {
      await queryInterface.addColumn('gliders', 'manufactureDate', {
        type: Sequelize.DATEONLY,
        allowNull: true,
        defaultValue: null
      });
    }

    if (!glidersTable.serialNumber) {
      await queryInterface.addColumn('gliders', 'serialNumber', {
        type: Sequelize.STRING(100),
        allowNull: true,
        defaultValue: null
      });
    }
  },

  down: async queryInterface => {
    const glidersTable = await queryInterface.describeTable('gliders');

    for (const column of ['serialNumber', 'manufactureDate', 'buyDate', 'gliderType', 'enClass', 'size']) {
      if (glidersTable[column]) {
        await queryInterface.removeColumn('gliders', column);
      }
    }
  }
};
