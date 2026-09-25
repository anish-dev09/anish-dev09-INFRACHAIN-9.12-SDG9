'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.createTable('projects', {
      id: {
        type: Sequelize.UUID,
        defaultValue: Sequelize.UUIDV4,
        primaryKey: true
      },
      projectId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        unique: true
      },
      name: {
        type: Sequelize.STRING,
        allowNull: false
      },
      description: {
        type: Sequelize.TEXT,
        allowNull: false
      },
      category: {
        type: Sequelize.ENUM('transport', 'energy', 'water', 'telecom', 'social', 'mixed'),
        allowNull: false
      },
      location: {
        type: Sequelize.STRING,
        allowNull: false
      },
      fundingGoal: {
        type: Sequelize.DECIMAL(20, 2),
        allowNull: false
      },
      fundsRaised: {
        type: Sequelize.DECIMAL(20, 2),
        defaultValue: 0
      },
      fundsReleased: {
        type: Sequelize.DECIMAL(20, 2),
        defaultValue: 0
      },
      interestRateAnnual: {
        type: Sequelize.DECIMAL(5, 2),
        allowNull: false
      },
      durationMonths: {
        type: Sequelize.INTEGER,
        allowNull: false
      },
      projectWallet: {
        type: Sequelize.STRING(42),
        allowNull: false
      },
      managerId: {
        type: Sequelize.UUID,
        allowNull: false,
        references: {
          model: 'users',
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL'
      },
      status: {
        type: Sequelize.ENUM('draft', 'active', 'funded', 'in_progress', 'completed', 'cancelled'),
        defaultValue: 'draft',
        allowNull: false
      },
      images: {
        type: Sequelize.JSONB,
        defaultValue: []
      },
      documents: {
        type: Sequelize.JSONB,
        defaultValue: {}
      },
      startDate: {
        type: Sequelize.DATE,
        allowNull: true
      },
      expectedEndDate: {
        type: Sequelize.DATE,
        allowNull: true
      },
      actualEndDate: {
        type: Sequelize.DATE,
        allowNull: true
      },
      sdgGoals: {
        type: Sequelize.JSONB,
        defaultValue: [9]
      },
      contractAddress: {
        type: Sequelize.STRING(42),
        allowNull: true
      },
      transactionHash: {
        type: Sequelize.STRING(66),
        allowNull: true
      },
      investorCount: {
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

    await queryInterface.addIndex('projects', ['projectId']);
    await queryInterface.addIndex('projects', ['status']);
    await queryInterface.addIndex('projects', ['category']);
    await queryInterface.addIndex('projects', ['managerId']);
  },

  down: async (queryInterface) => {
    await queryInterface.dropTable('projects');
  }
};
