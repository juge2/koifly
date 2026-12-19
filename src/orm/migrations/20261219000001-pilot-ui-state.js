'use strict';


/**
 * Adds persisted UI state to pilots. Layout/filter preferences are stored
 * separately for desktop and mobile viewports as a JSON object.
 */
module.exports = {
  up: async (queryInterface, Sequelize) => {
    const pilotsTable = await queryInterface.describeTable('pilots');

    if (!pilotsTable.uiState) {
      await queryInterface.addColumn('pilots', 'uiState', {
        type: Sequelize.JSON,
        allowNull: true,
        defaultValue: null,
        comment: 'Persisted desktop and mobile UI customizations'
      });
    }
  },

  down: async queryInterface => {
    const pilotsTable = await queryInterface.describeTable('pilots');

    if (pilotsTable.uiState) {
      await queryInterface.removeColumn('pilots', 'uiState');
    }
  }
};
