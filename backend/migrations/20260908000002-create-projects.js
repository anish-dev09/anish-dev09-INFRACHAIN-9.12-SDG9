'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.createTable('projects', {
      id: {
        type: Sequelize.UUID,
        defaultValue: Sequelize.UUIDV4,
        primaryKey: true,
        allowNull: false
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
        allowNull: true,
        references: {
          model: 'users',
          key: 'id'
        },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL'
      },
      status: {
        type: Sequelize.ENUM('draft', 'active', 'funded', 'in_progress', 'completed', 'cancelled'),
        defaultValue: 'active',
        allowNull: false
      },
      targetCompletionDate: {
        type: Sequelize.DATE,
        allowNull: false
      },
      actualCompletionDate: {
        type: Sequelize.DATE,
        allowNull: true
      },
      contractAddress: {
        type: Sequelize.STRING(42),
        allowNull: true
      },
      milestoneCount: {
        type: Sequelize.INTEGER,
        defaultValue: 0
      },
      investorCount: {
        type: Sequelize.INTEGER,
        defaultValue: 0
      },
      impactMetrics: {
        type: Sequelize.JSONB,
        defaultValue: {}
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

    await queryInterface.addIndex('projects', ['projectId']);
    await queryInterface.addIndex('projects', ['category']);
    await queryInterface.addIndex('projects', ['status']);
    await queryInterface.addIndex('projects', ['managerId']);
  },

  down: async (queryInterface) => {
    await queryInterface.dropTable('projects');
  }
};
