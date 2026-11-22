/* eslint-disable new-cap */
import Sequelize from 'sequelize';
import db from '../sequelize-db';
import errorMessages from '../../errors/error-messages';
import isDate from '../validation-helpers/is-date';
import Glider from './gliders';


const GliderInspection = db.define(
  'gliderInspection',

  // attributes
  {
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
      allowNull: false,
      validate: {
        isDate: isDate
      }
    },

    company: {
      type: Sequelize.STRING(100),
      allowNull: false,
      defaultValue: '',
      validate: {
        len: {
          args: [0, 100],
          msg: errorMessages.MAX_LENGTH.replace('%field', 'Inspection company').replace('%max', '100')
        }
      }
    },

    notes: {
      type: Sequelize.TEXT,
      allowNull: false,
      defaultValue: '',
      validate: {
        len: {
          args: [0, 10000],
          msg: errorMessages.MAX_LENGTH.replace('%field', 'Inspection notes').replace('%max', '10000')
        }
      }
    },

    airtimeAtInspection: {
      type: Sequelize.INTEGER,
      allowNull: false,
      defaultValue: 0,
      validate: {
        isInt: { msg: errorMessages.POSITIVE_ROUND.replace('%field', 'Airtime at inspection') },
        min: {
          args: [ 0 ],
          msg: errorMessages.POSITIVE_ROUND.replace('%field', 'Airtime at inspection')
        }
      }
    },

    see: {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: true,
      validate: { isIn: [ [0, 1, true, false] ] }
    }
  },

  // options
  {
    timestamps: true,

    indexes: [
      {
        name: 'gliderInspectionGliderId',
        fields: [ 'gliderId' ]
      },
      {
        name: 'gliderInspectionGliderIdDate',
        fields: ['gliderId', 'date']
      }
    ]
  }
);


Glider.hasMany(GliderInspection, {
  as: 'Inspections',
  foreignKey: 'gliderId',
  constraints: false
});

GliderInspection.belongsTo(Glider, {
  as: 'Glider',
  foreignKey: 'gliderId',
  constraints: false
});


export default GliderInspection;
