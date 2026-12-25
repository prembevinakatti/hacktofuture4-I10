const mongoose = require('mongoose');
require('dotenv').config();
const User = require('./models/User');

async function ensureAccount({ name, email, password, role, department }) {
  let user = await User.findOne({ email });
  if (!user) user = new User({ email });

  user.name = name;
  user.password = password;
  user.role = role;
  user.department = department;
  await user.save();
  return user;
}

async function seedAdmin() {
  try {
    await mongoose.connect(process.env.MONGO_URI || 'mongodb://localhost:27017/smart-city-complaints');
    console.log('Connected to MongoDB');

    // Create or reset the demo admin without deleting its existing record.
    const adminUser = await ensureAccount({
      name: 'Chief Administrative Commissioner',
      email: 'admin@jansetu.city',
      password: 'adminPassword123',
      role: 'admin',
      department: 'City Administration'
    });
    console.log('✅ Created Super Admin:', adminUser.email);

    await ensureAccount({
      name: 'Dept Manager (Water)',
      email: 'admin@city.gov',
      password: 'password123',
      role: 'authority',
      department: 'Water Supply'
    });
    console.log('✅ Created Department Officer: admin@city.gov (Water Supply)');

    // 2. Department Officers
    const deptAccounts = [
      { name: 'Sanitation Officer Sharma', email: 'sanitation@jansetu.city', department: 'Sanitation' },
      { name: 'Water Works Director Rao', email: 'water@jansetu.city', department: 'Water Supply' },
      { name: 'Roads Lead Patel', email: 'roads@jansetu.city', department: 'Public Works' },
      { name: 'Electricity Officer Verma', email: 'electric@jansetu.city', department: 'Electric Board' }
    ];

    for (const d of deptAccounts) {
      await ensureAccount({
        name: d.name,
        email: d.email,
        password: 'adminPassword123',
        role: 'authority',
        department: d.department
      });
      console.log(`✅ Created Department Officer: ${d.email} (${d.department})`);
    }

    console.log('🎉 ALL ADMIN & AUTHORITY ACCOUNTS ARE READY!');
    process.exit(0);
  } catch (err) {
    console.error('Error creating admin accounts:', err);
    process.exit(1);
  }
}

seedAdmin();
