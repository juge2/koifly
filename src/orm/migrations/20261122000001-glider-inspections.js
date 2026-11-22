/* eslint-disable new-cap */
/* eslint-disable no-console */
'use strict';

require('@babel/register');


module.exports = {
  up: async (queryInterface, Sequelize) => {
    const glidersTable = await queryInterface.describeTable('gliders');

    if (!glidersTable.inspectionIntervalMonths) {
      await queryInterface.addColumn('gliders', 'inspectionIntervalMonths', {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 24,
        comment: 'Months between periodic inspections'
      });
    }

    if (!glidersTable.inspectionIntervalHours) {
      await queryInterface.addColumn('gliders', 'inspectionIntervalHours', {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 150,
        comment: 'Flight hours between periodic inspections'
      });
    }

    const tables = await queryInterface.showAllTables();
    const hasInspectionsTable = tables.some(table => {
      return (typeof table === 'string' ? table : table.tableName) === 'gliderInspections';
    });

    if (!hasInspectionsTable) {
      await queryInterface.createTable('gliderInspections', {
        id: {
          type: Sequelize.INTEGER,
          autoIncrement: true,
          unique: true,
          primaryKey: true
        },
        gliderId: {
          type: Sequelize.INTEGER,
          allowNull: false
        },
        date: {
          type: Sequelize.DATEONLY,
          allowNull: false
        },
        company: {
          type: Sequelize.STRING(100),
          allowNull: false,
          defaultValue: ''
        },
        notes: {
          type: Sequelize.TEXT,
          allowNull: false,
          defaultValue: ''
        },
        airtimeAtInspection: {
          type: Sequelize.INTEGER,
          allowNull: false,
          defaultValue: 0,
          comment: 'Glider total airtime in minutes at inspection'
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

      await queryInterface.addIndex('gliderInspections', [ 'gliderId' ], {
        name: 'gliderInspectionGliderId'
      });
      await queryInterface.addIndex('gliderInspections', ['gliderId', 'date'], {
        name: 'gliderInspectionGliderIdDate'
      });
    }
  },

  down: async queryInterface => {
    const tables = await queryInterface.showAllTables();
    const hasInspectionsTable = tables.some(table => {
      return (typeof table === 'string' ? table : table.tableName) === 'gliderInspections';
    });

    if (hasInspectionsTable) {
      await queryInterface.dropTable('gliderInspections');
    }

    const glidersTable = await queryInterface.describeTable('gliders');

    if (glidersTable.inspectionIntervalHours) {
      await queryInterface.removeColumn('gliders', 'inspectionIntervalHours');
    }
    if (glidersTable.inspectionIntervalMonths) {
      await queryInterface.removeColumn('gliders', 'inspectionIntervalMonths');
    }
  }
};
