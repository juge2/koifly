/* eslint-disable no-console */
'use strict';

require('@babel/register');

const BATCH_SIZE = 100;

const isTowClimbExcluded = value => {
  if (value === null || value === undefined) {
    return true;
  }
  return value === true || value === 1 || value === '1';
};


/**
 * Recalculates flight metrics for all flights which have IGC files.
 * Uses the same formulas as the app.
 * @param {object} queryInterface
 * @returns {Promise}
 */
async function backfillFlightMetrics(queryInterface) {
  const igcService = require('../../services/igc-service').default;

  const pilotsResult = await queryInterface.sequelize.query(
    'SELECT `id`, `altitudeUnit`, `excludeTowClimb` FROM `pilots`'
  );
  const sitesResult = await queryInterface.sequelize.query(
    'SELECT `id`, `launchType` FROM `sites`'
  );

  const pilotsById = pilotsResult[0].reduce((map, pilot) => {
    map[pilot.id] = pilot;
    return map;
  }, {});
  const launchTypesBySiteId = sitesResult[0].reduce((map, site) => {
    map[site.id] = site.launchType;
    return map;
  }, {});

  let offset = 0;
  let processed = 0;

  for (;;) {
    const flightsResult = await queryInterface.sequelize.query(
      'SELECT `id`, `pilotId`, `siteId`, `igc` FROM `flights` ' +
      'WHERE `igc` IS NOT NULL ORDER BY `id` LIMIT :limit OFFSET :offset',
      { replacements: { limit: BATCH_SIZE, offset } }
    );
    const flights = flightsResult[0];

    if (!flights.length) {
      break;
    }

    for (const flight of flights) {
      const pilot = pilotsById[flight.pilotId] || {};

      try {
        const { flightPoints } = igcService.getIgcTrackDetails(flight.igc, pilot.altitudeUnit || 'meters');
        const metrics = igcService.getFlightMetrics(flightPoints, {
          launchType: launchTypesBySiteId[flight.siteId] || 'foot',
          excludeTowClimb: isTowClimbExcluded(pilot.excludeTowClimb)
        });

        await queryInterface.bulkUpdate('flights', {
          groundDistance: metrics.groundDistance,
          averageGroundSpeed: metrics.averageGroundSpeed,
          altitudeGain: metrics.altitudeGain
        }, { id: flight.id });
        processed++;
      } catch (error) {
        console.error(`Unable to calculate metrics for flight ${flight.id}:`, error.message);
      }
    }

    offset += flights.length;
  }

  console.log(`Flight metrics backfilled for ${processed} flights.`);
}


module.exports = {
  up: async (queryInterface, Sequelize) => {
    const flightsTable = await queryInterface.describeTable('flights');

    if (flightsTable.trackDistance) {
      await queryInterface.removeColumn('flights', 'trackDistance');
    }

    if (!flightsTable.groundDistance) {
      await queryInterface.addColumn('flights', 'groundDistance', {
        type: Sequelize.FLOAT,
        allowNull: true,
        defaultValue: null,
        comment: '2D distance along the IGC track (meters)'
      });
    }

    if (!flightsTable.averageGroundSpeed) {
      await queryInterface.addColumn('flights', 'averageGroundSpeed', {
        type: Sequelize.FLOAT,
        allowNull: true,
        defaultValue: null,
        comment: 'Average ground speed from IGC track (m/s)'
      });
    }

    if (!flightsTable.altitudeGain) {
      await queryInterface.addColumn('flights', 'altitudeGain', {
        type: Sequelize.FLOAT,
        allowNull: true,
        defaultValue: null,
        comment: 'Total altitude gain from IGC track (meters)'
      });
    }

    const pilotsTable = await queryInterface.describeTable('pilots');

    if (!pilotsTable.excludeTowClimb) {
      await queryInterface.addColumn('pilots', 'excludeTowClimb', {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: true,
        comment: 'Exclude initial winch tow climb from altitude gain'
      });
    }

    await backfillFlightMetrics(queryInterface);
  },

  down: async queryInterface => {
    const flightsTable = await queryInterface.describeTable('flights');

    if (flightsTable.altitudeGain) {
      await queryInterface.removeColumn('flights', 'altitudeGain');
    }
    if (flightsTable.averageGroundSpeed) {
      await queryInterface.removeColumn('flights', 'averageGroundSpeed');
    }
    if (flightsTable.groundDistance) {
      await queryInterface.removeColumn('flights', 'groundDistance');
    }

    const pilotsTable = await queryInterface.describeTable('pilots');

    if (pilotsTable.excludeTowClimb) {
      await queryInterface.removeColumn('pilots', 'excludeTowClimb');
    }
  }
};
