/* eslint-disable new-cap */
import Sequelize from 'sequelize';
import db from '../sequelize-db';
import Group from './groups';
import Flight from './flights';


const FlightGroup = db.define(
  'flightGroup',

  // attributes
  {
    id: {
      type: Sequelize.INTEGER,
      autoIncrement: true,
      unique: true,
      primaryKey: true
    },

    flightId: {
      type: Sequelize.INTEGER,
      allowNull: false
    },

    groupId: {
      type: Sequelize.INTEGER,
      allowNull: false
    }
  },

  // options
  {
    timestamps: true,

    indexes: [
      {
        name: 'flightGroupFlightIdGroupId',
        unique: true,
        fields: ['flightId', 'groupId']
      },
      {
        name: 'flightGroupGroupId',
        fields: [ 'groupId' ]
      }
    ]
  }
);


Flight.hasMany(FlightGroup, {
  as: 'FlightGroups',
  foreignKey: 'flightId',
  constraints: false
});

FlightGroup.belongsTo(Flight, {
  as: 'Flight',
  foreignKey: 'flightId',
  constraints: false
});

Group.hasMany(FlightGroup, {
  as: 'FlightGroups',
  foreignKey: 'groupId',
  constraints: false
});

FlightGroup.belongsTo(Group, {
  as: 'Group',
  foreignKey: 'groupId',
  constraints: false
});


export default FlightGroup;
