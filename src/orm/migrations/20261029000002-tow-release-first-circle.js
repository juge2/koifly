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


async function recalculateWinchTowMetrics(queryInterface) {
  const igcService = require('../../services/igc-service').default;

  const pilotsResult = await queryInterface.sequelize.query(
    'SELECT `id`, `excludeTowClimb` FROM `pilots`'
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
      if (launchTypesBySiteId[flight.siteId] !== 'winch') {
        continue;
      }

      const pilot = pilotsById[flight.pilotId] || {};

      try {
        const { flightPoints } = igcService.getIgcTrackDetails(flight.igc, 'meters');
        const circles = igcService.getCircles(flightPoints);
        const metrics = igcService.getFlightMetrics(flightPoints, {
          launchType: 'winch',
          excludeTowClimb: isTowClimbExcluded(pilot.excludeTowClimb),
          circles
        });

        await queryInterface.bulkUpdate('flights', {
          towClimb: metrics.towClimb,
          altitudeGain: metrics.altitudeGain
        }, { id: flight.id });
        processed++;
      } catch (error) {
        console.error(`Unable to recalculate tow metrics for flight ${flight.id}:`, error.message);
      }
    }

    offset += flights.length;
  }

  console.log(`Tow metrics recalculated for ${processed} winch flights.`);
}


module.exports = {
  up: async queryInterface => {
    await recalculateWinchTowMetrics(queryInterface);
  },

  down: async () => {}
};
