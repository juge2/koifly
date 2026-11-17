/* eslint-disable no-console */
'use strict';

require('@babel/register');

const BATCH_SIZE = 100;

const CIRCLE_COLUMNS = [
  'circleCount',
  'leftCircleCount',
  'rightCircleCount',
  'flatCircleCount',
  'thermalCircleCount',
  'downCircleCount',
  'spiralCircleCount',
  'thermalEventCount',
  'thermalGainAvg',
  'thermalGainMax'
];


async function backfillCircleMetrics(queryInterface) {
  const igcService = require('../../services/igc-service').default;

  let offset = 0;
  let processed = 0;

  for (;;) {
    const flightsResult = await queryInterface.sequelize.query(
      'SELECT `id`, `igc` FROM `flights` ' +
      'WHERE `igc` IS NOT NULL ORDER BY `id` LIMIT :limit OFFSET :offset',
      { replacements: { limit: BATCH_SIZE, offset } }
    );
    const flights = flightsResult[0];

    if (!flights.length) {
      break;
    }

    for (const flight of flights) {
      try {
        const { flightPoints } = igcService.getIgcTrackDetails(flight.igc, 'meters');
        const metrics = igcService.getCircleMetrics(flightPoints);
        const update = {};

        CIRCLE_COLUMNS.forEach(column => {
          update[column] = metrics[column];
        });

        await queryInterface.bulkUpdate('flights', update, { id: flight.id });
        processed++;
      } catch (error) {
        console.error(`Unable to calculate circle metrics for flight ${flight.id}:`, error.message);
      }
    }

    offset += flights.length;
  }

  console.log(`Circle metrics backfilled for ${processed} flights.`);
}


module.exports = {
  up: async (queryInterface, Sequelize) => {
    const flightsTable = await queryInterface.describeTable('flights');
    const columns = {
      circleCount: {
        type: Sequelize.INTEGER,
        allowNull: true,
        defaultValue: null,
        comment: 'Number of complete circles (360 degree turns)'
      },
      leftCircleCount: {
        type: Sequelize.INTEGER,
        allowNull: true,
        defaultValue: null,
        comment: 'Number of left-turning circles'
      },
      rightCircleCount: {
        type: Sequelize.INTEGER,
        allowNull: true,
        defaultValue: null,
        comment: 'Number of right-turning circles'
      },
      flatCircleCount: {
        type: Sequelize.INTEGER,
        allowNull: true,
        defaultValue: null,
        comment: 'Number of circles with less than 5 meters altitude change'
      },
      thermalCircleCount: {
        type: Sequelize.INTEGER,
        allowNull: true,
        defaultValue: null,
        comment: 'Number of circles gaining at least 5 meters'
      },
      downCircleCount: {
        type: Sequelize.INTEGER,
        allowNull: true,
        defaultValue: null,
        comment: 'Number of circles losing 5 to 20 meters'
      },
      spiralCircleCount: {
        type: Sequelize.INTEGER,
        allowNull: true,
        defaultValue: null,
        comment: 'Number of circles losing at least 20 meters'
      },
      thermalEventCount: {
        type: Sequelize.INTEGER,
        allowNull: true,
        defaultValue: null,
        comment: 'Number of thermal events (3 or more consecutive thermal circles)'
      },
      thermalGainAvg: {
        type: Sequelize.FLOAT,
        allowNull: true,
        defaultValue: null,
        comment: 'Average altitude gain per thermal event (meters)'
      },
      thermalGainMax: {
        type: Sequelize.FLOAT,
        allowNull: true,
        defaultValue: null,
        comment: 'Maximum altitude gain of a thermal event (meters)'
      }
    };

    for (const columnName of CIRCLE_COLUMNS) {
      if (!flightsTable[columnName]) {
        await queryInterface.addColumn('flights', columnName, columns[columnName]);
      }
    }

    await backfillCircleMetrics(queryInterface);
  },

  down: async queryInterface => {
    const flightsTable = await queryInterface.describeTable('flights');

    for (const columnName of CIRCLE_COLUMNS) {
      if (flightsTable[columnName]) {
        await queryInterface.removeColumn('flights', columnName);
      }
    }
  }
};
