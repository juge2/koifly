'use strict';


/**
 * Adds media records for uploaded photos/videos/files and external cloud links
 * referenced by flights. Notes keep media IDs in their existing attachments list.
 */
module.exports = {
  up: async (queryInterface, Sequelize) => {
    const tables = await queryInterface.showAllTables();
    const hasMediaTable = tables.some(table => {
      return (typeof table === 'string' ? table : table.tableName) === 'media';
    });

    if (!hasMediaTable) {
      await queryInterface.createTable('media', {
        id: {
          type: Sequelize.INTEGER,
          autoIncrement: true,
          unique: true,
          primaryKey: true
        },
        pilotId: {
          type: Sequelize.INTEGER,
          allowNull: false
        },
        flightId: {
          type: Sequelize.INTEGER,
          allowNull: false
        },
        type: {
          type: Sequelize.ENUM('photo', 'video', 'file'), // eslint-disable-line new-cap
          allowNull: false,
          defaultValue: 'file'
        },
        source: {
          type: Sequelize.ENUM('upload', 'external'), // eslint-disable-line new-cap
          allowNull: false,
          defaultValue: 'upload'
        },
        title: {
          type: Sequelize.STRING(200), // eslint-disable-line new-cap
          allowNull: false,
          defaultValue: ''
        },
        caption: {
          type: Sequelize.TEXT,
          allowNull: false,
          defaultValue: ''
        },
        mimeType: {
          type: Sequelize.STRING(100), // eslint-disable-line new-cap
          allowNull: true,
          defaultValue: null
        },
        fileName: {
          type: Sequelize.STRING(500), // eslint-disable-line new-cap
          allowNull: true,
          defaultValue: null
        },
        sizeBytes: {
          type: Sequelize.BIGINT,
          allowNull: false,
          defaultValue: 0
        },
        storageId: {
          type: Sequelize.STRING(100), // eslint-disable-line new-cap
          allowNull: true,
          defaultValue: null
        },
        storageKey: {
          type: Sequelize.STRING(500), // eslint-disable-line new-cap
          allowNull: true,
          defaultValue: null
        },
        externalUrl: {
          type: Sequelize.TEXT,
          allowNull: true,
          defaultValue: null
        },
        takenAt: {
          type: Sequelize.DATE,
          allowNull: true,
          defaultValue: null
        },
        gpsLat: {
          type: Sequelize.FLOAT,
          allowNull: true,
          defaultValue: null
        },
        gpsLng: {
          type: Sequelize.FLOAT,
          allowNull: true,
          defaultValue: null
        },
        gpsAltitude: {
          type: Sequelize.FLOAT,
          allowNull: true,
          defaultValue: null
        },
        orientation: {
          type: Sequelize.INTEGER,
          allowNull: true,
          defaultValue: null
        },
        see: {
          type: Sequelize.BOOLEAN,
          allowNull: false,
          defaultValue: true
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

      await queryInterface.addIndex('media', [ 'pilotId' ], {
        name: 'mediaPilotId'
      });
      await queryInterface.addIndex('media', [ 'flightId' ], {
        name: 'mediaFlightId'
      });
      await queryInterface.addIndex('media', ['pilotId', 'sizeBytes'], {
        name: 'mediaPilotIdSizeBytes'
      });
    }
  },

  down: async queryInterface => {
    const tables = await queryInterface.showAllTables();
    const hasMediaTable = tables.some(table => {
      return (typeof table === 'string' ? table : table.tableName) === 'media';
    });
    if (hasMediaTable) {
      await queryInterface.dropTable('media');
    }
  }
};
