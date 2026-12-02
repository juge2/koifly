'use strict';

const parseProfile = value => {
  if (!value) {
    return null;
  }
  if (typeof value === 'object') {
    return value;
  }
  try {
    return JSON.parse(value);
  } catch (e) {
    return null;
  }
};


/**
 * Adds a cached "max height above ground" metric to flights. The value comes
 * from the terrain profile, which is computed lazily when a flight is opened.
 */
module.exports = {
  up: async (queryInterface, Sequelize) => {
    const flightsTable = await queryInterface.describeTable('flights');

    if (!flightsTable.altitudeAboveGround) {
      await queryInterface.addColumn('flights', 'altitudeAboveGround', {
        type: Sequelize.FLOAT,
        allowNull: true,
        defaultValue: null,
        comment: 'Maximum height above the terrain along the flight track (meters)'
      });
    }

    // Backfill from the terrain profiles that were already computed.
    const flights = await queryInterface.sequelize.query(
      'SELECT `id`, `terrainProfile` FROM `flights` WHERE `terrainProfile` IS NOT NULL',
      { type: queryInterface.sequelize.QueryTypes.SELECT }
    );

    for (const flight of flights) {
      const profile = parseProfile(flight.terrainProfile);
      const maxAgl = profile && profile.maxAgl !== undefined ? profile.maxAgl : null;

      if (maxAgl !== null && maxAgl !== undefined) {
        await queryInterface.bulkUpdate(
          'flights',
          { altitudeAboveGround: maxAgl },
          { id: flight.id }
        );
      }
    }
  },

  down: async queryInterface => {
    const flightsTable = await queryInterface.describeTable('flights');

    if (flightsTable.altitudeAboveGround) {
      await queryInterface.removeColumn('flights', 'altitudeAboveGround');
    }
  }
};
