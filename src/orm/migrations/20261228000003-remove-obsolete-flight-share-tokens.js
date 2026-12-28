'use strict';


/**
 * Public flights now use their normal numeric flight URL, so the per-flight
 * share selector/hash columns introduced for the abandoned token links are no
 * longer needed.
 */
module.exports = {
  up: async queryInterface => {
    const table = await queryInterface.describeTable('flights');

    if (table.shareSelector) {
      const indexes = await queryInterface.showIndex('flights');
      const hasShareIndex = (indexes || []).some(index => index.name === 'flightShareSelector');
      if (hasShareIndex) {
        await queryInterface.removeIndex('flights', 'flightShareSelector');
      }
    }
    if (table.shareTokenHash) {
      await queryInterface.removeColumn('flights', 'shareTokenHash');
    }
    if (table.shareSelector) {
      await queryInterface.removeColumn('flights', 'shareSelector');
    }
  },

  down: async (queryInterface, Sequelize) => {
    const table = await queryInterface.describeTable('flights');

    if (!table.shareSelector) {
      await queryInterface.addColumn('flights', 'shareSelector', {
        type: Sequelize.STRING(64), // eslint-disable-line new-cap
        allowNull: true,
        defaultValue: null
      });
    }
    if (!table.shareTokenHash) {
      await queryInterface.addColumn('flights', 'shareTokenHash', {
        type: Sequelize.STRING(255), // eslint-disable-line new-cap
        allowNull: true,
        defaultValue: null
      });
    }

    const updatedTable = await queryInterface.describeTable('flights');
    if (updatedTable.shareSelector) {
      const indexes = await queryInterface.showIndex('flights');
      const hasShareIndex = (indexes || []).some(index => index.name === 'flightShareSelector');
      if (!hasShareIndex) {
        await queryInterface.addIndex('flights', [ 'shareSelector' ], {
          name: 'flightShareSelector',
          unique: true
        });
      }
    }
  }
};
