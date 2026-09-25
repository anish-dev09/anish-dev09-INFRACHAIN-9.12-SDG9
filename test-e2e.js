const { ethers } = require('ethers');
const axios = require('axios');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, 'backend', '.env') });
const { Project, User, Investment } = require(path.join(__dirname, 'backend', 'src', 'models'));

const API_BASE = 'http://localhost:5000/api';

async function main() {
  console.log("🚀 Starting End-to-End Investor Workflow Verification\n");

  // Setup local ethers provider connected to hardhat network
  const provider = new ethers.JsonRpcProvider('http://127.0.0.1:8545');
  
  // Wait for hardhat node
  try {
    await provider.getNetwork();
  } catch (err) {
    console.error("❌ Hardhat node is not running. Please start it with 'npx hardhat node' inside the contracts/ directory.");
    process.exit(1);
  }

  // Get signers from hardhat node
  const signers = await provider.listAccounts();
  const deployer = await provider.getSigner(signers[0].address);
  const investor = await provider.getSigner(signers[1].address);
  const projectWallet = await provider.getSigner(signers[2].address);

  console.log("👨‍💼 Deployer Address:", deployer.address);
  console.log("💰 Investor Address:", investor.address);
  console.log("🏗️  Project Wallet:", projectWallet.address);

  // 1. Load addresses
  const addressPath = path.join(__dirname, 'contracts', 'addresses.json');
  let addresses;
  try {
    addresses = JSON.parse(fs.readFileSync(addressPath, 'utf8'));
  } catch (e) {
    console.log("⚠️ addresses.json not found in contracts/ - trying root...");
    addresses = JSON.parse(fs.readFileSync(path.join(__dirname, 'addresses.json'), 'utf8'));
  }

  // 2. Setup Contracts
  console.log("\n📄 Loading Contracts...");
  const BondIssuanceABI = require(path.join(__dirname, 'contracts', 'artifacts', 'contracts', 'BondIssuance.sol', 'BondIssuance.json')).abi;

  const bondIssuance = new ethers.Contract(addresses.bondIssuance, BondIssuanceABI, deployer);
  
  // 3. Create Project on Blockchain
  console.log("\n🏗️  Creating Project on Blockchain...");
  let onChainProjectId = 1;
  try {
    const tx = await bondIssuance.createProject(
      "E2E Test Solar Farm",
      ethers.parseEther("100"), // 100 ETH goal
      850, // 8.5%
      24, // 24 months
      projectWallet.address
    );
    await tx.wait();
    console.log(`✅ Project created on-chain with ID: ${onChainProjectId}`);
  } catch (err) {
    console.log("⚠️ Project creation error (might already exist):", err.message);
  }

  // 4. Create Project in Database
  console.log("\n🗄️  Seeding Project in Database...");
  const manager = await User.findOrCreate({
    where: { email: 'manager@e2e.com' },
    defaults: {
      name: 'E2E Manager',
      walletAddress: deployer.address,
      role: 'project_manager'
    }
  });

  const [dbProject, created] = await Project.findOrCreate({
    where: { projectId: onChainProjectId },
    defaults: {
      name: "E2E Test Solar Farm",
      description: "A test project for end-to-end verification",
      category: "energy",
      location: "Virtual",
      fundingGoal: 100, // 100 ETH
      interestRateAnnual: 8.5,
      durationMonths: 24,
      projectWallet: projectWallet.address,
      managerId: manager[0].id,
      status: "active"
    }
  });
  if (!created) {
    await dbProject.update({ status: 'active' });
  }
  console.log(`✅ Project seeded in DB with UUID: ${dbProject.id}`);

  // 5. User Authentication Flow
  console.log("\n🔐 Starting Authentication Flow...");
  const client = axios.create({ baseURL: API_BASE });
  let token;

  try {
    console.log(`   -> Requesting nonce for ${investor.address}`);
    const nonceRes = await client.get(`/auth/nonce?walletAddress=${investor.address}`);
    const message = nonceRes.data.message;

    console.log(`   -> Signing message...`);
    const signature = await investor.signMessage(message);

    console.log(`   -> Submitting signature to backend...`);
    try {
      const loginRes = await client.post('/auth/login', {
        walletAddress: investor.address,
        signature,
        message
      });
      token = loginRes.data.token;
      console.log(`✅ Logged in successfully.`);
    } catch (err) {
      if (err.response && err.response.status === 404) {
        console.log(`   -> User not found, registering...`);
        const newNonceRes = await client.get(`/auth/nonce?walletAddress=${investor.address}`);
        const newMsg = newNonceRes.data.message;
        const newSig = await investor.signMessage(newMsg);
        
        const regRes = await client.post('/auth/register', {
          walletAddress: investor.address,
          email: 'investor@e2e.com',
          name: 'E2E Investor',
          signature: newSig,
          message: newMsg
        });
        token = regRes.data.token;
        console.log(`✅ Registered and logged in successfully.`);
      } else {
        throw err;
      }
    }
  } catch (err) {
    console.error("❌ Authentication failed:", err.response ? err.response.data : err.message);
    process.exit(1);
  }

  await User.update({ kycStatus: 'verified' }, { where: { walletAddress: investor.address } });
  client.defaults.headers.common['Authorization'] = `Bearer ${token}`;

  // 6. Validate Investment
  console.log("\n🔍 Validating Investment Request...");
  const investAmount = "10"; 
  try {
    const valRes = await client.post('/investments/validate', {
      projectId: dbProject.id,
      amount: investAmount
    });
    console.log("✅ Backend validation passed!");
  } catch (err) {
    console.error("❌ Validation failed:", err.response ? err.response.data : err.message);
    process.exit(1);
  }

  // 7. Execute Blockchain Transaction
  console.log(`\n💸 Executing Blockchain Transaction (${investAmount} ETH)...`);
  let txHash, tokensMinted;
  try {
    const bondIssuanceInvestor = bondIssuance.connect(investor);
    const tx = await bondIssuanceInvestor.investInProject(onChainProjectId, {
      value: ethers.parseEther(investAmount)
    });
    console.log(`   -> Transaction submitted. Waiting for confirmation...`);
    const receipt = await tx.wait();
    txHash = receipt.hash;
    tokensMinted = 100; // Mocking parsed amount for script simplicity
    console.log(`✅ Transaction confirmed! TX Hash: ${txHash}`);
  } catch (err) {
    console.error("❌ Blockchain transaction failed:", err.message);
    process.exit(1);
  }

  // 8. Record Investment on Backend
  console.log("\n💾 Recording Investment on Backend...");
  try {
    const recordRes = await client.post('/investments', {
      projectId: dbProject.id,
      amount: investAmount,
      tokensMinted: tokensMinted,
      transactionHash: txHash
    });
    console.log("✅ Investment successfully recorded!");
  } catch (err) {
    console.error("❌ Failed to record investment:", err.response ? err.response.data : err.message);
    process.exit(1);
  }

  // 9. Verify Portfolio
  console.log("\n📊 Verifying Portfolio Updates...");
  try {
    const portRes = await client.get('/investments/my');
    const investments = portRes.data.investments;
    
    const ourInv = investments.find(i => i.transactionHash === txHash);
    if (ourInv) {
      console.log(`✅ Verified! Investment found in portfolio.`);
      console.log(`   Project: ${ourInv.project.name}`);
      console.log(`   Amount: ${ourInv.amount} ETH`);
    } else {
      console.error("❌ Investment not found in portfolio!");
      process.exit(1);
    }
  } catch (err) {
    console.error("❌ Failed to fetch portfolio:", err.response ? err.response.data : err.message);
    process.exit(1);
  }

  console.log("\n🎉 END-TO-END WORKFLOW VERIFIED SUCCESSFULLY! 🎉\n");
  process.exit(0);
}

main().catch(console.error);
