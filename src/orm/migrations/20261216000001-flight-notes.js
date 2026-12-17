'use strict';


/**
 * Adds structured in-flight notes to flights. Notes are markdown-enabled
 * sections anchored to track points (or unanchored), with an attachments list
 * reserved for photos and other media. Remarks stay untouched.
 */
module.exports = {
  up: async (queryInterface, Sequelize) => {
    const flightsTable = await queryInterface.describeTable('flights');

    if (!flightsTable.notes) {
      await queryInterface.addColumn('flights', 'notes', {
        type: Sequelize.JSON,
        allowNull: true,
        defaultValue: null,
        comment: 'In-flight notes anchored to track points (JSON object)'
      });
    }
  },

  down: async queryInterface => {
    const flightsTable = await queryInterface.describeTable('flights');

    if (flightsTable.notes) {
      await queryInterface.removeColumn('flights', 'notes');
    }
  }
};
