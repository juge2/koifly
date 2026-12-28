/* eslint-disable new-cap */
import Sequelize from 'sequelize';
import db from '../sequelize-db';
import errorMessages from '../../errors/error-messages';
import isUnique from '../validation-helpers/is-unique';


const Group = db.define(
  'group',

  // attributes
  {
    id: {
      type: Sequelize.INTEGER,
      autoIncrement: true,
      unique: true,
      primaryKey: true
    },

    name: {
      type: Sequelize.STRING(100),
      allowNull: false,
      validate: {
        notEmpty: { msg: errorMessages.NOT_EMPTY.replace('%field', 'Group name') },
        len: {
          args: [1, 100],
          msg: errorMessages.MAX_LENGTH.replace('%field', 'Group name').replace('%max', '100')
        }
      }
    },

    description: {
      type: Sequelize.TEXT,
      allowNull: false,
      defaultValue: '',
      validate: {
        len: {
          args: [0, 2000],
          msg: errorMessages.MAX_LENGTH.replace('%field', 'Description').replace('%max', '2000')
        }
      }
    }
  },

  // options
  {
    timestamps: true,

    hooks: {
      beforeValidate: function(instance, options) {
        const errorMsg = errorMessages.DOUBLE_VALUE.replace('%field', 'Group');
        return isUnique(Group, instance, 'name', errorMsg, options.transaction, true, false);
      }
    },

    indexes: [
      {
        name: 'groupName',
        fields: [ 'name' ],
        type: 'UNIQUE'
      }
    ]
  }
);


export default Group;
