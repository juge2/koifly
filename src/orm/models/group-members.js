/* eslint-disable new-cap */
import Sequelize from 'sequelize';
import db from '../sequelize-db';
import Group from './groups';
import Pilot from './pilots';


const GroupMember = db.define(
  'groupMember',

  // attributes
  {
    id: {
      type: Sequelize.INTEGER,
      autoIncrement: true,
      unique: true,
      primaryKey: true
    },

    groupId: {
      type: Sequelize.INTEGER,
      allowNull: false
    },

    pilotId: {
      type: Sequelize.INTEGER,
      allowNull: false
    },

    role: {
      type: Sequelize.ENUM('admin', 'member'),
      allowNull: false,
      defaultValue: 'member',
      validate: {
        isIn: [ ['admin', 'member'] ]
      }
    },

    joinedAt: {
      type: Sequelize.DATE,
      allowNull: false,
      defaultValue: Sequelize.NOW
    }
  },

  // options
  {
    timestamps: true,

    indexes: [
      {
        name: 'groupMemberGroupIdPilotId',
        unique: true,
        fields: ['groupId', 'pilotId']
      },
      {
        name: 'groupMemberPilotId',
        fields: [ 'pilotId' ]
      }
    ]
  }
);


Group.hasMany(GroupMember, {
  as: 'Members',
  foreignKey: 'groupId',
  constraints: false
});

GroupMember.belongsTo(Group, {
  as: 'Group',
  foreignKey: 'groupId',
  constraints: false
});

Pilot.hasMany(GroupMember, {
  as: 'GroupMemberships',
  foreignKey: 'pilotId',
  constraints: false
});

GroupMember.belongsTo(Pilot, {
  as: 'Pilot',
  foreignKey: 'pilotId',
  constraints: false
});


export default GroupMember;
