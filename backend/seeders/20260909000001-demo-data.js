'use strict';
const { v4: uuidv4 } = require('uuid');

module.exports = {
  up: async (queryInterface, Sequelize) => {
    // Generate UUIDs to reuse in relations
    const adminId = uuidv4();
    const managerId = uuidv4();
    const projectId = uuidv4();

    // 1. Seed Users
    await queryInterface.bulkInsert('users', [
      {
        id: adminId,
        walletAddress: '0x0000000000000000000000000000000000000000',
        email: 'admin@infrachain.com',
        name: 'System Admin',
        role: 'admin',
        kycStatus: 'verified',
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date()
      },
      {
        id: managerId,
        walletAddress: '0x1111111111111111111111111111111111111111',
        email: 'manager@infrachain.com',
        name: 'Project Manager',
        role: 'project_manager',
        kycStatus: 'verified',
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date()
      }
    ], {});

    // 2. Seed Project
    await queryInterface.bulkInsert('projects', [
      {
        id: projectId,
        projectId: 1001,
        name: 'Green Energy Solar Farm',
        description: 'A 50MW solar farm providing clean energy to the local grid.',
        category: 'energy',
        location: 'Nevada, USA',
        fundingGoal: 5000000.00,
        fundsRaised: 0,
        fundsReleased: 0,
        interestRateAnnual: 8.5,
        durationMonths: 24,
        projectWallet: '0x2222222222222222222222222222222222222222',
        managerId: managerId,
        status: 'active',
        images: JSON.stringify(['https://example.com/solar1.jpg']),
        documents: JSON.stringify({ pitch: 'https://example.com/pitch.pdf' }),
        startDate: new Date(),
        expectedEndDate: new Date(new Date().setMonth(new Date().getMonth() + 24)),
        sdgGoals: JSON.stringify([7, 9, 13]), // Array types typically need JSON stringify or PG array format
        investorCount: 0,
        createdAt: new Date(),
        updatedAt: new Date()
      }
    ], {});
  },

  down: async (queryInterface, Sequelize) => {
    await queryInterface.bulkDelete('projects', null, {});
    await queryInterface.bulkDelete('users', null, {});
  }
};
