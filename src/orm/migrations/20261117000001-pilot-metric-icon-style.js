'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    const tableInfo = await queryInterface.describeTable('pilots');

    if (!tableInfo.metricIconStyle) {
      await queryInterface.addColumn('pilots', 'metricIconStyle', {
        type: Sequelize.ENUM('colored', 'monochrome'), // eslint-disable-line new-cap
        allowNull: false,
        defaultValue: 'colored'
      });
    }
  },

  down: async queryInterface => {
    const tableInfo = await queryInterface.describeTable('pilots');

    if (tableInfo.metricIconStyle) {
      await queryInterface.removeColumn('pilots', 'metricIconStyle');
    }
  }
};
