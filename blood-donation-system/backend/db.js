const Database = require('better-sqlite3');
const path = require('path');
const bcrypt = require('bcryptjs');

const db = new Database(path.join(__dirname, 'data', 'blood_donation.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// ---------- SCHEMA ----------
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password TEXT NOT NULL,
  phone TEXT,
  role TEXT NOT NULL DEFAULT 'donor', -- 'donor' | 'admin'
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS donors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blood_group TEXT NOT NULL,
  district TEXT NOT NULL,
  age INTEGER,
  weight REAL,
  last_donation_date TEXT,      -- ISO date or NULL
  is_available INTEGER DEFAULT 1,
  total_donations INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  requester_name TEXT NOT NULL,
  contact_phone TEXT NOT NULL,
  blood_group TEXT NOT NULL,
  district TEXT NOT NULL,
  hospital TEXT NOT NULL,
  units_needed INTEGER DEFAULT 1,
  urgency TEXT DEFAULT 'normal', -- 'critical' | 'urgent' | 'normal'
  status TEXT DEFAULT 'pending', -- 'pending' | 'matched' | 'fulfilled' | 'cancelled'
  notes TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS donations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  donor_id INTEGER NOT NULL REFERENCES donors(id) ON DELETE CASCADE,
  request_id INTEGER REFERENCES requests(id) ON DELETE SET NULL,
  donation_date TEXT DEFAULT CURRENT_TIMESTAMP,
  units INTEGER DEFAULT 1,
  status TEXT DEFAULT 'completed' -- 'pledged' | 'completed'
);
`);

// ---------- SEED (only if empty) ----------
const userCount = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
if (userCount === 0) {
  const insertUser = db.prepare(
    `INSERT INTO users (name, email, password, phone, role) VALUES (?,?,?,?,?)`
  );
  const insertDonor = db.prepare(
    `INSERT INTO donors (user_id, blood_group, district, age, weight, last_donation_date, is_available, total_donations)
     VALUES (?,?,?,?,?,?,?,?)`
  );

  const hash = (pw) => bcrypt.hashSync(pw, 8);

  // Admin account
  insertUser.run('System Admin', 'admin@blooddonation.bd', hash('admin123'), '01700000000', 'admin');

  // Sample donors
  const sample = [
    ['Rafiq Islam', 'rafiq@example.com', 'A+', 'Dhaka', 28, 68, null, 1, 0],
    ['Sadia Akter', 'sadia@example.com', 'O-', 'Dhaka', 24, 55, '2026-05-10', 1, 3],
    ['Tanvir Ahmed', 'tanvir@example.com', 'B+', 'Chattogram', 31, 72, '2026-07-20', 1, 5],
    ['Nusrat Jahan', 'nusrat@example.com', 'AB+', 'Sylhet', 26, 58, null, 1, 1],
    ['Kamal Hossain', 'kamal@example.com', 'O+', 'Dhaka', 35, 80, '2026-01-15', 1, 8],
    ['Farhana Rahman', 'farhana@example.com', 'A-', 'Rajshahi', 29, 60, null, 1, 2],
  ];
  for (const [name, email, bg, dist, age, weight, last, avail, total] of sample) {
    const info = insertUser.run(name, email, hash('donor123'), '017' + Math.floor(10000000 + Math.random()*89999999), 'donor');
    insertDonor.run(info.lastInsertRowid, bg, dist, age, weight, last, avail, total);
  }

  console.log('Database seeded with admin account (admin@blooddonation.bd / admin123) and sample donors (password: donor123)');
}

module.exports = db;
