/* eslint-disable new-cap */
import Sequelize from 'sequelize';
import db from '../sequelize-db';
import errorMessages from '../../errors/error-messages';
import Group from './groups';
import Pilot from './pilots';


const GroupInvitation = db.define(
  'groupInvitation',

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

    invitedById: {
      type: Sequelize.INTEGER,
      allowNull: false
    },

    email: {
      type: Sequelize.STRING(254),
      allowNull: true,
      defaultValue: null,
      validate: {
        len: {
          args: [0, 254],
          msg: errorMessages.MAX_LENGTH.replace('%field', 'Email').replace('%max', '254')
        }
      }
    },

    selector: {
      type: Sequelize.STRING(64),
      allowNull: false
    },

    tokenHash: {
      type: Sequelize.STRING(255),
      allowNull: false
    },

    encryptedVerifier: {
      type: Sequelize.STRING(255),
      allowNull: true,
      defaultValue: null,
      comment: 'Encrypted invite link verifier for redisplaying reusable links'
    },

    type: {
      type: Sequelize.ENUM('email', 'link'),
      allowNull: false,
      defaultValue: 'email',
      validate: {
        isIn: [ ['email', 'link'] ]
      }
    },

    status: {
      type: Sequelize.ENUM('pending', 'accepted', 'revoked'),
      allowNull: false,
      defaultValue: 'pending',
      validate: {
        isIn: [ ['pending', 'accepted', 'revoked'] ]
      }
    },

    expiresAt: {
      type: Sequelize.DATE,
      allowNull: true,
      defaultValue: null
    }
  },

  // options
  {
    timestamps: true,

    indexes: [
      {
        name: 'groupInvitationSelector',
        unique: true,
        fields: [ 'selector' ]
      },
      {
        name: 'groupInvitationGroupId',
        fields: [ 'groupId' ]
      },
      {
        name: 'groupInvitationEmail',
        fields: [ 'email' ]
      },
      {
        name: 'groupInvitationStatus',
        fields: [ 'status' ]
      }
    ]
  }
);


Group.hasMany(GroupInvitation, {
  as: 'Invitations',
  foreignKey: 'groupId',
  constraints: false
});

GroupInvitation.belongsTo(Group, {
  as: 'Group',
  foreignKey: 'groupId',
  constraints: false
});

Pilot.hasMany(GroupInvitation, {
  as: 'SentGroupInvitations',
  foreignKey: 'invitedById',
  constraints: false
});

GroupInvitation.belongsTo(Pilot, {
  as: 'Inviter',
  foreignKey: 'invitedById',
  constraints: false
});


export default GroupInvitation;
