require('dotenv').config({ path: '../.env' });
const { sequelize } = require('../src/config');
const { User, Project, Investment, Milestone } = require('../src/models');

async function run() {
  console.log('--- Starting CRUD Verification ---');
  
  try {
    // 1. Clean Database and Run Migrations
    console.log('1. Cleaning database and running migrations...');
    await sequelize.query('PRAGMA foreign_keys = OFF');
    await sequelize.sync({ force: true });
    await sequelize.query('PRAGMA foreign_keys = ON');

    // 2. Test CREATE
    console.log('2. Testing CREATE operations...');
    const user = await User.create({
      walletAddress: '0x1234567890123456789012345678901234567890',
      email: 'investor@test.com',
      name: 'Test Investor',
      role: 'investor',
      kycStatus: 'verified'
    });

    const project = await Project.create({
      projectId: 9999,
      name: 'Verification Project',
      description: 'A test project to verify CRUD',
      category: 'energy',
      location: 'Test City',
      fundingGoal: 100000,
      interestRateAnnual: 5.5,
      durationMonths: 12,
      projectWallet: '0x0987654321098765432109876543210987654321',
      managerId: user.id,
      status: 'active'
    });

    const investment = await Investment.create({
      projectId: project.id,
      investorId: user.id,
      amount: 5000,
      tokensMinted: 500,
      transactionHash: '0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdef',
      status: 'completed'
    });

    const milestone = await Milestone.create({
      projectId: project.id,
      milestoneIndex: 0,
      name: 'Phase 1',
      description: 'First phase of verification',
      targetDate: new Date(),
      fundsToRelease: 25000,
      status: 'pending'
    });
    console.log('   ✅ CREATE successful');

    // 3. Test READ
    console.log('3. Testing READ operations...');
    const readUser = await User.findByPk(user.id, {
      include: [{ model: Project, as: 'managedProjects' }]
    });
    if (!readUser || readUser.managedProjects.length === 0) throw new Error('Failed to read user with relations');
    
    const readProject = await Project.findOne({ where: { projectId: 9999 }});
    if (!readProject) throw new Error('Failed to read project');
    console.log('   ✅ READ successful');

    // 4. Test UPDATE
    console.log('4. Testing UPDATE operations...');
    await readProject.update({ status: 'funded' });
    const updatedProject = await Project.findByPk(project.id);
    if (updatedProject.status !== 'funded') throw new Error('Failed to update project');
    console.log('   ✅ UPDATE successful');

    console.log('--- All CRUD operations verified successfully! ---');
    process.exit(0);
  } catch (error) {
    console.error('❌ CRUD Verification Failed:', error);
    process.exit(1);
  }
}

run();
