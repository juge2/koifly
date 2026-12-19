/* eslint-disable new-cap */
import Sequelize from 'sequelize';
import db from '../sequelize-db';
import errorMessages from '../../errors/error-messages';
import isUnique from '../validation-helpers/is-unique';
import { parseUiState } from '../../utils/ui-state';


const Pilot = db.define(
  'pilot',

  // attributes
  {
    id: {
      type: Sequelize.INTEGER,
      autoIncrement: true,
      unique: true,
      primaryKey: true
    },

    userName: {
      type: Sequelize.STRING(100), // eslint-disable-line new-cap
      allowNull: true,
      validate: {
        len: {
          args: [0, 100],
          msg: errorMessages.MAX_LENGTH.replace('%field', 'User Name').replace('%max', '100')
        }
      }
    },

    email: {
      type: Sequelize.STRING,
      allowNull: false,
      set: function(value) {
        this.setDataValue('email', value.toLowerCase());
      },
      validate: {
        isEmail: { msg: errorMessages.NOT_VALID_EMAIL }
      }
    },

    password: {
      type: Sequelize.STRING,
      allowNull: false
    },

    initialFlightNum: {
      type: Sequelize.INTEGER,
      allowNull: false,
      defaultValue: 0,
      validate: {
        isInt: { msg: errorMessages.POSITIVE_ROUND.replace('%field', 'Initial Flight Number') },
        min: {
          args: [ 0 ],
          msg: errorMessages.POSITIVE_ROUND.replace('%field', 'Initial Flight Number')
        }
      }
    },

    initialAirtime: {
      type: Sequelize.INTEGER,
      allowNull: false,
      defaultValue: 0,
      validate: {
        isInt: { msg: errorMessages.POSITIVE_ROUND.replace('%field', 'Initial Airtime') },
        min: {
          args: [ 0 ],
          msg: errorMessages.POSITIVE_ROUND.replace('%field', 'Initial Airtime')
        }
      }
    },

    altitudeUnit: {
      type: Sequelize.ENUM('meters', 'feet'), // eslint-disable-line new-cap
      allowNull: false,
      defaultValue: 'meters',
      validate: { isIn: [ ['meters', 'feet'] ] }
    },

    distanceUnit: {
      type: Sequelize.ENUM('kilometers', 'miles'), // eslint-disable-line new-cap
      allowNull: false,
      defaultValue: 'kilometers',
      validate: { isIn: [ ['kilometers', 'miles'] ] }
    },

    excludeTowClimb: {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: true
    },

    metricIconStyle: {
      type: Sequelize.ENUM('colored', 'monochrome'), // eslint-disable-line new-cap
      allowNull: false,
      defaultValue: 'colored',
      validate: { isIn: [ ['colored', 'monochrome'] ] }
    },

    mapProvider: {
      type: Sequelize.STRING(50), // eslint-disable-line new-cap
      allowNull: false,
      defaultValue: 'google',
      validate: { isIn: [ ['google', 'osm', 'cesium'] ] }
    },

    tagScope: {
      type: Sequelize.ENUM('global', 'personal'), // eslint-disable-line new-cap
      allowNull: false,
      defaultValue: 'global',
      validate: { isIn: [ ['global', 'personal'] ] }
    },

    uiState: {
      type: Sequelize.JSON,
      allowNull: true,
      defaultValue: null,
      comment: 'Persisted desktop and mobile UI customizations'
    },

    token: {
      type: Sequelize.STRING(64), // eslint-disable-line new-cap
      allowNull: true,
      defaultValue: null,
      validate: {
        len: {
          args: [0, 64],
          msg: errorMessages.MAX_LENGTH.replace('%field', 'token!!!').replace('%max', '64')
        }
      }
    },

    tokenExpirationTime: {
      type: Sequelize.BIGINT(14), // eslint-disable-line new-cap
      allowNull: true,
      defaultValue: null
    },

    isSubscribed: {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: false
    },

    isActivated: {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: true
    }
  },

  // options
  {
    timestamps: true, // automatically adds fields updatedAt and createdAt

    hooks: {
      // MariaDB hands JSON columns back as strings; keep uiState an object.
      afterFind: function(result) {
        const records = Array.isArray(result) ? result : [ result ];
        records.forEach(record => {
          const values = record && (record.dataValues || record);
          if (!values) {
            return;
          }
          if (typeof values.uiState === 'string') {
            values.uiState = parseUiState(values.uiState);
          }
        });
      },

      beforeValidate: function(instance, options) {
        const errorMsg = errorMessages.EXISTENT_EMAIL;
        return isUnique(Pilot, instance, 'email', errorMsg, options.transaction, true);
      }
    },

    indexes: [
      {
        name: 'pilotEmail',
        fields: [ 'email' ],
        type: 'UNIQUE'
      }
    ]
  }
);


export default Pilot;
