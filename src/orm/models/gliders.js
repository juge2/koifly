/* eslint-disable new-cap */
import Sequelize from 'sequelize';
import db from '../sequelize-db';
import errorMessages from '../../errors/error-messages';
import isUnique from '../validation-helpers/is-unique';
import ormConstants from '../../constants/orm-constants';
import { normalizeTags } from '../../utils/tags';

import Pilot from './pilots';


const Glider = db.define(
  'glider',

  // attributes
  {
    id: {
      type: Sequelize.INTEGER,
      autoIncrement: true,
      unique: true,
      primaryKey: true
    },

    name: {
      type: Sequelize.STRING(100), // eslint-disable-line new-cap
      allowNull: false,
      validate: {
        len: {
          args: [0, 100],
          msg: errorMessages.MAX_LENGTH.replace('%field', 'Glider Name').replace('%max', '100')
        }
      }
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

    inspectionIntervalMonths: {
      type: Sequelize.INTEGER,
      allowNull: false,
      defaultValue: 24,
      validate: {
        isInt: { msg: errorMessages.POSITIVE_ROUND.replace('%field', 'Inspection interval') },
        min: {
          args: [ 1 ],
          msg: errorMessages.POSITIVE_ROUND.replace('%field', 'Inspection interval')
        }
      }
    },

    inspectionIntervalHours: {
      type: Sequelize.INTEGER,
      allowNull: false,
      defaultValue: 150,
      validate: {
        isInt: { msg: errorMessages.POSITIVE_ROUND.replace('%field', 'Inspection interval') },
        min: {
          args: [ 1 ],
          msg: errorMessages.POSITIVE_ROUND.replace('%field', 'Inspection interval')
        }
      }
    },

    size: {
      type: Sequelize.STRING(50),
      allowNull: true,
      defaultValue: null
    },

    enClass: {
      type: Sequelize.ENUM('A', 'B', 'C', 'D', 'CCC'), // eslint-disable-line new-cap
      allowNull: true,
      defaultValue: null
    },

    gliderType: {
      type: Sequelize.STRING(100),
      allowNull: true,
      defaultValue: null
    },

    manufacturer: {
      type: Sequelize.STRING(100), // eslint-disable-line new-cap
      allowNull: true,
      defaultValue: null
    },

    buyDate: {
      type: Sequelize.DATEONLY,
      allowNull: true,
      defaultValue: null
    },

    manufactureDate: {
      type: Sequelize.DATEONLY,
      allowNull: true,
      defaultValue: null
    },

    serialNumber: {
      type: Sequelize.STRING(100),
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

    see: {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: true,
      validate: { isIn: [ [0, 1, true, false] ] }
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
        }
      }
    },

    hooks: {
      afterFind: function(result) {
        const records = Array.isArray(result) ? result : [ result ];
        records.forEach(record => {
          const values = record && (record.dataValues || record);
          if (values && typeof values.tags === 'string') {
            values.tags = normalizeTags(values.tags);
          }
        });
      },

      beforeValidate: function(instance, options) {
        const errorMsg = errorMessages.DOUBLE_VALUE.replace('%field', 'Glider');
        return isUnique(Glider, instance, 'name', errorMsg, options.transaction);
      }
    },

    indexes: [
      {
        name: 'gliderPilotId',
        fields: [ 'pilotId' ]
      },
      {
        name: 'gliderUpdatedAt',
        fields: [ 'updatedAt' ]
      }
    ]
  }
);


Pilot.hasMany(Glider, {
  as: 'Gliders', // pilotInstance.getGliders, pilotInstance.setGliders
  foreignKey: 'pilotId',
  constraints: false
});


export default Glider;
