'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.createTable('transactions', {
      id: {
        type: Sequelize.UUID,
        defaultValue: Sequelize.UUIDV4,
        primaryKey: true,
        allowNull: false
      },
      userId: {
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
        allowNull: true,
        references: {
          model: 'projects',
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL'
      },
      type: {
        type: Sequelize.ENUM(
          'investment',
          'interest_claim',
          'milestone_completion',
          'fund_release',
          'token_transfer'
        ),
        allowNull: false
      },
      transactionHash: {
        type: Sequelize.STRING(66),
        allowNull: false,
        unique: true
      },
      from: {
        type: Sequelize.STRING(42),
        allowNull: false
      },
      to: {
        type: Sequelize.STRING(42),
        allowNull: false
      },
      amount: {
        type: Sequelize.DECIMAL(20, 8),
        allowNull: false
      },
      tokenAmount: {
        type: Sequelize.DECIMAL(20, 8),
        allowNull: true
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
      gasPrice: {
        type: Sequelize.STRING,
        allowNull: true
      },
      metadata: {
        type: Sequelize.JSONB,
        defaultValue: {}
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

    await queryInterface.addIndex('transactions', ['userId']);
    await queryInterface.addIndex('transactions', ['projectId']);
    await queryInterface.addIndex('transactions', ['transactionHash']);
    await queryInterface.addIndex('transactions', ['type']);
    await queryInterface.addIndex('transactions', ['status']);
  },

  down: async (queryInterface) => {
    await queryInterface.dropTable('transactions');
  }
};
