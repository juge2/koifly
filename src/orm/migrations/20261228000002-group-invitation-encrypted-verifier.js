'use strict';


/**
 * Stores an encrypted copy of group invite link verifiers so admins can
 * revisit and copy existing reusable links. Verification still uses the hash.
 */
module.exports = {
  up: async (queryInterface, Sequelize) => {
    const table = await queryInterface.describeTable('groupInvitations');

    if (!table.encryptedVerifier) {
      await queryInterface.addColumn('groupInvitations', 'encryptedVerifier', {
        type: Sequelize.STRING(255), // eslint-disable-line new-cap
        allowNull: true,
        defaultValue: null,
        comment: 'Encrypted invite link verifier for redisplaying reusable links'
      });
    }
  },

  down: async queryInterface => {
    const table = await queryInterface.describeTable('groupInvitations');

    if (table.encryptedVerifier) {
      await queryInterface.removeColumn('groupInvitations', 'encryptedVerifier');
    }
  }
};
