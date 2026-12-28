'use strict';


/**
 * Adds the groups/sharing schema foundation:
 * - groups, group membership and invitations
 * - flight-to-group links
 * - flight visibility / public share token columns
 * - site visibility (public by default)
 *
 * Existing flights become private ("me") and existing sites become public.
 * The legacy buddies table is intentionally left in place for rollback safety.
 */
module.exports = {
  up: async (queryInterface, Sequelize) => {
    const tables = await queryInterface.showAllTables();
    const hasTable = name => tables.some(table => {
      return (typeof table === 'string' ? table : table.tableName) === name;
    });

    if (!hasTable('groups')) {
      await queryInterface.createTable('groups', {
        id: {
          type: Sequelize.INTEGER,
          autoIncrement: true,
          unique: true,
          primaryKey: true
        },
        name: {
          type: Sequelize.STRING(100), // eslint-disable-line new-cap
          allowNull: false
        },
        description: {
          type: Sequelize.TEXT,
          allowNull: false,
          defaultValue: ''
        },
        createdAt: {
          type: Sequelize.DATE,
          allowNull: false
        },
        updatedAt: {
          type: Sequelize.DATE,
          allowNull: false
        }
      });

      await queryInterface.addIndex('groups', [ 'name' ], {
        name: 'groupName',
        unique: true
      });
    }

    if (!hasTable('groupMembers')) {
      await queryInterface.createTable('groupMembers', {
        id: {
          type: Sequelize.INTEGER,
          autoIncrement: true,
          unique: true,
          primaryKey: true
        },
        groupId: {
          type: Sequelize.INTEGER,
          allowNull: false
        },
        pilotId: {
          type: Sequelize.INTEGER,
          allowNull: false
        },
        role: {
          type: Sequelize.ENUM('admin', 'member'), // eslint-disable-line new-cap
          allowNull: false,
          defaultValue: 'member'
        },
        joinedAt: {
          type: Sequelize.DATE,
          allowNull: false,
          defaultValue: Sequelize.literal('CURRENT_TIMESTAMP')
        },
        createdAt: {
          type: Sequelize.DATE,
          allowNull: false
        },
        updatedAt: {
          type: Sequelize.DATE,
          allowNull: false
        }
      });

      await queryInterface.addIndex('groupMembers', ['groupId', 'pilotId'], {
        name: 'groupMemberGroupIdPilotId',
        unique: true
      });
      await queryInterface.addIndex('groupMembers', [ 'pilotId' ], {
        name: 'groupMemberPilotId'
      });
    }

    if (!hasTable('groupInvitations')) {
      await queryInterface.createTable('groupInvitations', {
        id: {
          type: Sequelize.INTEGER,
          autoIncrement: true,
          unique: true,
          primaryKey: true
        },
        groupId: {
          type: Sequelize.INTEGER,
          allowNull: false
        },
        invitedById: {
          type: Sequelize.INTEGER,
          allowNull: false
        },
        email: {
          type: Sequelize.STRING(254), // eslint-disable-line new-cap
          allowNull: true,
          defaultValue: null
        },
        selector: {
          type: Sequelize.STRING(64), // eslint-disable-line new-cap
          allowNull: false
        },
        tokenHash: {
          type: Sequelize.STRING(255), // eslint-disable-line new-cap
          allowNull: false
        },
        type: {
          type: Sequelize.ENUM('email', 'link'), // eslint-disable-line new-cap
          allowNull: false,
          defaultValue: 'email'
        },
        status: {
          type: Sequelize.ENUM('pending', 'accepted', 'revoked'), // eslint-disable-line new-cap
          allowNull: false,
          defaultValue: 'pending'
        },
        expiresAt: {
          type: Sequelize.DATE,
          allowNull: true,
          defaultValue: null
        },
        createdAt: {
          type: Sequelize.DATE,
          allowNull: false
        },
        updatedAt: {
          type: Sequelize.DATE,
          allowNull: false
        }
      });

      await queryInterface.addIndex('groupInvitations', [ 'selector' ], {
        name: 'groupInvitationSelector',
        unique: true
      });
      await queryInterface.addIndex('groupInvitations', [ 'groupId' ], {
        name: 'groupInvitationGroupId'
      });
      await queryInterface.addIndex('groupInvitations', [ 'email' ], {
        name: 'groupInvitationEmail'
      });
      await queryInterface.addIndex('groupInvitations', [ 'status' ], {
        name: 'groupInvitationStatus'
      });
    }

    if (!hasTable('flightGroups')) {
      await queryInterface.createTable('flightGroups', {
        id: {
          type: Sequelize.INTEGER,
          autoIncrement: true,
          unique: true,
          primaryKey: true
        },
        flightId: {
          type: Sequelize.INTEGER,
          allowNull: false
        },
        groupId: {
          type: Sequelize.INTEGER,
          allowNull: false
        },
        createdAt: {
          type: Sequelize.DATE,
          allowNull: false
        },
        updatedAt: {
          type: Sequelize.DATE,
          allowNull: false
        }
      });

      await queryInterface.addIndex('flightGroups', ['flightId', 'groupId'], {
        name: 'flightGroupFlightIdGroupId',
        unique: true
      });
      await queryInterface.addIndex('flightGroups', [ 'groupId' ], {
        name: 'flightGroupGroupId'
      });
    }

    const flightsTable = await queryInterface.describeTable('flights');

    if (!flightsTable.visibility) {
      await queryInterface.addColumn('flights', 'visibility', {
        type: Sequelize.ENUM('me', 'groups', 'public'), // eslint-disable-line new-cap
        allowNull: false,
        defaultValue: 'me'
      });
    }
    if (!flightsTable.shareSelector) {
      await queryInterface.addColumn('flights', 'shareSelector', {
        type: Sequelize.STRING(64), // eslint-disable-line new-cap
        allowNull: true,
        defaultValue: null
      });
    }
    if (!flightsTable.shareTokenHash) {
      await queryInterface.addColumn('flights', 'shareTokenHash', {
        type: Sequelize.STRING(255), // eslint-disable-line new-cap
        allowNull: true,
        defaultValue: null
      });
    }

    // Add columns first so existing rows always get the intended visibility.
    await queryInterface.sequelize.query("UPDATE `flights` SET `visibility` = 'me'");

    const updatedFlightsTable = await queryInterface.describeTable('flights');
    if (updatedFlightsTable.visibility) {
      await queryInterface.addIndex('flights', [ 'visibility' ], {
        name: 'flightVisibility'
      });
    }
    if (updatedFlightsTable.shareSelector) {
      await queryInterface.addIndex('flights', [ 'shareSelector' ], {
        name: 'flightShareSelector',
        unique: true
      });
    }

    const sitesTable = await queryInterface.describeTable('sites');

    if (!sitesTable.visibility) {
      await queryInterface.addColumn('sites', 'visibility', {
        type: Sequelize.ENUM('public', 'private'), // eslint-disable-line new-cap
        allowNull: false,
        defaultValue: 'public'
      });
    }

    await queryInterface.sequelize.query("UPDATE `sites` SET `visibility` = 'public'");

    const updatedSitesTable = await queryInterface.describeTable('sites');
    if (updatedSitesTable.visibility) {
      await queryInterface.addIndex('sites', [ 'visibility' ], {
        name: 'siteVisibility'
      });
    }
  },

  down: async queryInterface => {
    const tables = await queryInterface.showAllTables();
    const hasTable = name => tables.some(table => {
      return (typeof table === 'string' ? table : table.tableName) === name;
    });

    const sitesTable = await queryInterface.describeTable('sites');
    if (sitesTable.visibility) {
      await queryInterface.removeColumn('sites', 'visibility');
    }

    const flightsTable = await queryInterface.describeTable('flights');
    if (flightsTable.shareTokenHash) {
      await queryInterface.removeColumn('flights', 'shareTokenHash');
    }
    if (flightsTable.shareSelector) {
      await queryInterface.removeColumn('flights', 'shareSelector');
    }
    if (flightsTable.visibility) {
      await queryInterface.removeColumn('flights', 'visibility');
    }

    if (hasTable('flightGroups')) {
      await queryInterface.dropTable('flightGroups');
    }
    if (hasTable('groupInvitations')) {
      await queryInterface.dropTable('groupInvitations');
    }
    if (hasTable('groupMembers')) {
      await queryInterface.dropTable('groupMembers');
    }
    if (hasTable('groups')) {
      await queryInterface.dropTable('groups');
    }
  }
};
