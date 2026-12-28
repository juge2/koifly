/* eslint-disable new-cap */
import Sequelize from 'sequelize';
import db from '../sequelize-db';
import errorMessages from '../../errors/error-messages';
import isDate from '../validation-helpers/is-date';
import isValidId from '../validation-helpers/is-valid-id';
import ormConstants from '../../constants/orm-constants';
import { normalizeTags } from '../../utils/tags';

import Pilot from './pilots';
import Site from './sites';
import Glider from './gliders';


const Flight = db.define(
  'flight',

  // attributes
  {
    id: {
      type: Sequelize.INTEGER,
      autoIncrement: true,
      unique: true,
      primaryKey: true
    },

    date: {
      type: Sequelize.DATEONLY,
      allowNull: false,
      validate: {
        isDate: isDate
      }
    },

    time: {
      type: Sequelize.TIME,
      allowNull: true,
      defaultValue: null
    },

    siteId: {
      type: Sequelize.INTEGER,
      allowNull: true,
      defaultValue: null
    },

    altitude: {
      type: Sequelize.FLOAT,
      allowNull: false,
      defaultValue: 0,
      validate: {
        isFloat: { msg: errorMessages.POSITIVE_NUMBER.replace('%field', 'Altitude') },
        min: {
          args: [ 0 ],
          msg: errorMessages.POSITIVE_NUMBER.replace('%field', 'Altitude')
        }
      }
    },

    airtime: {
      type: Sequelize.INTEGER,
      allowNull: false,
      defaultValue: 0,
      validate: {
        isInt: { msg: errorMessages.POSITIVE_ROUND.replace('%field', 'Airtime') },
        min: {
          args: [ 0 ],
          msg: errorMessages.POSITIVE_ROUND.replace('%field', 'Airtime')
        }
      }
    },

    gliderId: {
      type: Sequelize.INTEGER,
      allowNull: true,
      defaultValue: null
    },

    remarks: {
      type: Sequelize.TEXT,
      allowNull: false,
      defaultValue: '',
      validate: {
        len: {
          args: [0, 10000],
          msg: errorMessages.MAX_LENGTH.replace('%field', 'Remarks').replace('%max', '10000')
        }
      }
    },

    tags: {
      type: Sequelize.JSON,
      allowNull: true,
      defaultValue: null,
      comment: 'Pilot-defined tags (JSON array of strings)'
    },

    notes: {
      type: Sequelize.JSON,
      allowNull: true,
      defaultValue: null,
      comment: 'In-flight notes anchored to track points (JSON object)'
    },

    igc: {
      type: Sequelize.TEXT('long'),
      allowNull: true,
      defaultValue: null
    },

    igcFileName: {
      type: Sequelize.TEXT,
      allowNull: true,
      defaultValue: null
    },

    maxAltitude: {
      type: Sequelize.FLOAT,
      allowNull: true,
      defaultValue: null
    },

    minAltitude: {
      type: Sequelize.FLOAT,
      allowNull: true,
      defaultValue: null
    },

    altitudeAboveGround: {
      type: Sequelize.FLOAT,
      allowNull: true,
      defaultValue: null,
      comment: 'Maximum height above the terrain along the flight track (meters)'
    },

    terrainProfile: {
      type: Sequelize.JSON,
      allowNull: true,
      defaultValue: null,
      comment: 'Terrain elevation samples along the flight track'
    },

    groundDistance: {
      type: Sequelize.FLOAT,
      allowNull: true,
      defaultValue: null
    },

    averageGroundSpeed: {
      type: Sequelize.FLOAT,
      allowNull: true,
      defaultValue: null
    },

    altitudeGain: {
      type: Sequelize.FLOAT,
      allowNull: true,
      defaultValue: null
    },

    towClimb: {
      type: Sequelize.FLOAT,
      allowNull: true,
      defaultValue: null
    },

    towTime: {
      type: Sequelize.INTEGER,
      allowNull: true,
      defaultValue: null
    },

    circleCount: {
      type: Sequelize.INTEGER,
      allowNull: true,
      defaultValue: null
    },

    leftCircleCount: {
      type: Sequelize.INTEGER,
      allowNull: true,
      defaultValue: null
    },

    rightCircleCount: {
      type: Sequelize.INTEGER,
      allowNull: true,
      defaultValue: null
    },

    flatCircleCount: {
      type: Sequelize.INTEGER,
      allowNull: true,
      defaultValue: null
    },

    thermalCircleCount: {
      type: Sequelize.INTEGER,
      allowNull: true,
      defaultValue: null
    },

    downCircleCount: {
      type: Sequelize.INTEGER,
      allowNull: true,
      defaultValue: null
    },

    spiralCircleCount: {
      type: Sequelize.INTEGER,
      allowNull: true,
      defaultValue: null
    },

    thermalEventCount: {
      type: Sequelize.INTEGER,
      allowNull: true,
      defaultValue: null
    },

    thermalGainAvg: {
      type: Sequelize.FLOAT,
      allowNull: true,
      defaultValue: null
    },

    thermalGainMax: {
      type: Sequelize.FLOAT,
      allowNull: true,
      defaultValue: null
    },

    xcDistance: {
      type: Sequelize.FLOAT,
      allowNull: true,
      defaultValue: null
    },

    xcCategory: {
      type: Sequelize.STRING(50),
      allowNull: true,
      defaultValue: null
    },

    xcScoreXcontest: {
      type: Sequelize.FLOAT,
      allowNull: true,
      defaultValue: null
    },

    xcScoreDhvxc: {
      type: Sequelize.FLOAT,
      allowNull: true,
      defaultValue: null
    },

    xcScoreOlcphg: {
      type: Sequelize.FLOAT,
      allowNull: true,
      defaultValue: null
    },

    xcScoreFfvl: {
      type: Sequelize.FLOAT,
      allowNull: true,
      defaultValue: null
    },

    xcResults: {
      type: Sequelize.TEXT,
      allowNull: true,
      defaultValue: null
    },

    see: {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: true,
      validate: { isIn: [ [0, 1, true, false] ] }
    },

    visibility: {
      type: Sequelize.ENUM('me', 'groups', 'public'), // eslint-disable-line new-cap
      allowNull: false,
      defaultValue: 'me',
      validate: { isIn: [ ['me', 'groups', 'public'] ] }
    },

    shareSelector: {
      type: Sequelize.STRING(64), // eslint-disable-line new-cap
      allowNull: true,
      defaultValue: null
    },

    shareTokenHash: {
      type: Sequelize.STRING(255), // eslint-disable-line new-cap
      allowNull: true,
      defaultValue: null
    },

    pilotId: {
      type: Sequelize.INTEGER,
      allowNull: false
    }
  },

  // options
  {
    timestamps: true, // automatically adds fields updatedAt and createdAt

    scopes: {
      [ormConstants.SCOPES.visible]: {
        where: {
          see: true
        }
      },
      [ormConstants.SCOPES.list]: {
        where: {
          see: true
        },
        attributes: {
          exclude: ['igc', 'igcFileName', 'xcResults', 'terrainProfile', 'notes', 'shareTokenHash']
        }
      }
    },

    hooks: {
      // MariaDB hands JSON columns back as strings; keep the field an object.
      afterFind: function(result) {
        const records = Array.isArray(result) ? result : [ result ];
        records.forEach(record => {
          const values = record && (record.dataValues || record);
          if (!values) {
            return;
          }

          if (typeof values.terrainProfile === 'string') {
            try {
              values.terrainProfile = JSON.parse(values.terrainProfile);
            } catch (e) {
              values.terrainProfile = null;
            }
          }

          if (typeof values.tags === 'string') {
            values.tags = normalizeTags(values.tags);
          }

          if (typeof values.notes === 'string') {
            try {
              values.notes = JSON.parse(values.notes);
            } catch (e) {
              values.notes = null;
            }
          }
        });
      },

      // Checks that site and glider ids exist.
      beforeValidate: function(instance, options) {
        const gliderErrorMsg = errorMessages.NOT_EXIST.replace('%field', 'Glider');
        const siteErrorMsg = errorMessages.NOT_EXIST.replace('%field', 'Site');

        return Promise.all([
          isValidId(Glider, instance.gliderId, null, gliderErrorMsg, options.transaction),
          isValidId(Site, instance.siteId, null, siteErrorMsg, options.transaction)
        ]);
      }
    },

    indexes: [
      {
        name: 'flightPilotId',
        fields: [ 'pilotId' ]
      },
      {
        name: 'flightPilotIdUpdatedAt',
        fields: ['pilotId', 'updatedAt']
      },
      {
        name: 'flightSiteId',
        fields: [ 'siteId' ]
      },
      {
        name: 'flightGliderId',
        fields: [ 'gliderId' ]
      },
      {
        name: 'flightUpdatedAt',
        fields: [ 'updatedAt' ]
      },
      {
        name: 'flightVisibility',
        fields: [ 'visibility' ]
      },
      {
        name: 'flightShareSelector',
        unique: true,
        fields: [ 'shareSelector' ]
      }
    ]
  }
);


Site.hasMany(Flight, {
  as: 'Flights', // siteInstance.getFlights, siteInstance.setFlights
  foreignKey: 'siteId',
  constraints: false
});

Glider.hasMany(Flight, {
  as: 'Flights', // gliderInstance.getFlights, gliderInstance.setFlights
  foreignKey: 'gliderId',
  constraints: false
});

Pilot.hasMany(Flight, {
  as: 'Flights', // pilotInstance.getFlights, pilotInstance.setFlights
  foreignKey: 'pilotId',
  constraints: false
});


export default Flight;
