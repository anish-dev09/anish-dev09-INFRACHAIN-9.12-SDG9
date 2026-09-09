'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.createTable('milestones', {
      id: {
        type: Sequelize.UUID,
        defaultValue: Sequelize.UUIDV4,
        primaryKey: true,
        allowNull: false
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
      milestoneIndex: {
        type: Sequelize.INTEGER,
        allowNull: false
      },
      name: {
        type: Sequelize.STRING,
        allowNull: false
      },
      description: {
        type: Sequelize.TEXT,
        allowNull: false
      },
      targetDate: {
        type: Sequelize.DATE,
        allowNull: false
      },
      fundsToRelease: {
        type: Sequelize.DECIMAL(20, 2),
        allowNull: false
      },
      status: {
        type: Sequelize.ENUM('pending', 'in_progress', 'completed', 'delayed', 'failed'),
        defaultValue: 'pending',
        allowNull: false
      },
      completedDate: {
        type: Sequelize.DATE,
        allowNull: true
      },
      evidenceHash: {
        type: Sequelize.STRING,
        allowNull: true
      },
      evidenceUrl: {
        type: Sequelize.STRING,
        allowNull: true
      },
      verifiedBy: {
        type: Sequelize.STRING(42),
        allowNull: true
      },
      verificationTransactionHash: {
        type: Sequelize.STRING(66),
        allowNull: true
      },
      verificationDate: {
        type: Sequelize.DATE,
        allowNull: true
      },
      notes: {
        type: Sequelize.TEXT,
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

    await queryInterface.addIndex('milestones', ['projectId']);
    await queryInterface.addIndex('milestones', ['status']);
    await queryInterface.addIndex('milestones', ['targetDate']);
  },

  down: async (queryInterface) => {
    await queryInterface.dropTable('milestones');
  }
};
