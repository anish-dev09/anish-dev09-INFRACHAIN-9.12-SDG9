'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.createTable('investments', {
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
      amount: {
        type: Sequelize.DECIMAL(20, 2),
        allowNull: false
      },
      tokensMinted: {
        type: Sequelize.DECIMAL(20, 8),
        allowNull: false
      },
      transactionHash: {
        type: Sequelize.STRING(66),
        allowNull: false,
        unique: true
      },
      blockNumber: {
        type: Sequelize.INTEGER,
        allowNull: true
      },
      status: {
        type: Sequelize.ENUM('pending', 'confirmed', 'failed'),
        defaultValue: 'pending',
        allowNull: false
      },
      gasUsed: {
        type: Sequelize.STRING,
        allowNull: true
      },
      gasFee: {
        type: Sequelize.DECIMAL(20, 8),
        allowNull: true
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

    await queryInterface.addIndex('investments', ['investorId']);
    await queryInterface.addIndex('investments', ['projectId']);
    await queryInterface.addIndex('investments', ['transactionHash']);
    await queryInterface.addIndex('investments', ['status']);
  },

  down: async (queryInterface) => {
    await queryInterface.dropTable('investments');
  }
};
