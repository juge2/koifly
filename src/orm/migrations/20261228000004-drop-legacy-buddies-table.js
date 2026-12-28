'use strict';


/**
 * The legacy buddy feature was never used in production and its application
 * code has been removed. Drop the unused table now.
 */
module.exports = {
  up: async queryInterface => {
    const tables = await queryInterface.showAllTables();
    const hasBuddiesTable = tables.some(table => {
      return (typeof table === 'string' ? table : table.tableName) === 'buddies';
    });

    if (hasBuddiesTable) {
      await queryInterface.dropTable('buddies');
    }
  },

  down: async () => {
    // The legacy buddy feature is gone and was never used in production.
  }
};
