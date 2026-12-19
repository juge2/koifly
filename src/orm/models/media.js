/* eslint-disable new-cap */
import Sequelize from 'sequelize';
import db from '../sequelize-db';

import Pilot from './pilots';
import Flight from './flights';


const Media = db.define(
  'media',

  {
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
      defaultValue: null,
      comment: 'Configured media storage identifier (uploads only)'
    },

    storageKey: {
      type: Sequelize.STRING(500), // eslint-disable-line new-cap
      allowNull: true,
      defaultValue: null,
      comment: 'Driver-relative storage key (uploads only)'
    },

    externalUrl: {
      type: Sequelize.TEXT,
      allowNull: true,
      defaultValue: null,
      comment: 'External cloud/public link (external media only)'
    },

    takenAt: {
      type: Sequelize.DATE,
      allowNull: true,
      defaultValue: null
    },

    gpsLat: {
      type: Sequelize.DOUBLE,
      allowNull: true,
      defaultValue: null
    },

    gpsLng: {
      type: Sequelize.DOUBLE,
      allowNull: true,
      defaultValue: null
    },

    gpsAltitude: {
      type: Sequelize.DOUBLE,
      allowNull: true,
      defaultValue: null
    },

    orientation: {
      type: Sequelize.INTEGER,
      allowNull: true,
      defaultValue: null,
      validate: {
        min: 1,
        max: 8
      }
    },

    see: {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: true
    }
  },

  {
    timestamps: true,

    indexes: [
      {
        name: 'mediaPilotId',
        fields: [ 'pilotId' ]
      },
      {
        name: 'mediaFlightId',
        fields: [ 'flightId' ]
      },
      {
        name: 'mediaPilotIdSizeBytes',
        fields: ['pilotId', 'sizeBytes']
      }
    ]
  }
);


Pilot.hasMany(Media, {
  as: 'Media',
  foreignKey: 'pilotId',
  constraints: false
});

Flight.hasMany(Media, {
  as: 'Media',
  foreignKey: 'flightId',
  constraints: false
});


export default Media;
