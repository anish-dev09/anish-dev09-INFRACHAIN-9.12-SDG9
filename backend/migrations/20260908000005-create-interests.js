'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.createTable('interests', {
      id: {
        type: Sequelize.UUID,
        defaultValue: Sequelize.UUIDV4,
        primaryKey: true,
        allowNull: false
      },
      investorId: {
        type: Sequelize.UUID,
        allowNull: false,
        references: {
          model: 'users',
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },
      projectId: {
        type: Sequelize.UUID,
        allowNull: false,
        references: {
          model: 'projects',
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE'
      },
      accruedAmount: {
        type: Sequelize.DECIMAL(20, 8),
        defaultValue: 0
      },
      claimedAmount: {
        type: Sequelize.DECIMAL(20, 8),
        defaultValue: 0
      },
      pendingAmount: {
        type: Sequelize.DECIMAL(20, 8),
        defaultValue: 0
      },
      lastAccrualDate: {
        type: Sequelize.DATE,
        allowNull: true
      },
      lastClaimDate: {
        type: Sequelize.DATE,
        allowNull: true
      },
      claimCount: {
        type: Sequelize.INTEGER,
        defaultValue: 0
      },
      createdAt: {
        type: Sequelize.DATE,
        allowNull: false
      },
      updatedAt: {
        type: Sequelize.DATE,
        allowNull: false
      }
    });

    await queryInterface.addIndex('interests', ['investorId']);
    await queryInterface.addIndex('interests', ['projectId']);
    await queryInterface.addIndex('interests', ['lastAccrualDate']);
  },

  down: async (queryInterface) => {
    await queryInterface.dropTable('interests');
  }
};
