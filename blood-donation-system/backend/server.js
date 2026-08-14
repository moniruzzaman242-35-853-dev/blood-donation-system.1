const express = require('express');
const cors = require('cors');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = 'blood-donation-secret-key-change-in-production';
const ELIGIBILITY_GAP_DAYS = 90; // must wait 90 days between donations

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ---------------- Blood compatibility rules ----------------
// For a given RECIPIENT blood group, which donor blood groups are compatible
const RECIPIENT_COMPATIBILITY = {
  'O-':  ['O-'],
  'O+':  ['O-', 'O+'],
  'A-':  ['O-', 'A-'],
  'A+':  ['O-', 'O+', 'A-', 'A+'],
  'B-':  ['O-', 'B-'],
  'B+':  ['O-', 'O+', 'B-', 'B+'],
  'AB-': ['O-', 'A-', 'B-', 'AB-'],
  'AB+': ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+'],
};

function daysBetween(dateStr) {
  if (!dateStr) return Infinity;
  const diffMs = Date.now() - new Date(dateStr).getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

function computeEligibility(donor) {
  const days = daysBetween(donor.last_donation_date);
  const eligible = donor.is_available === 1 && days >= ELIGIBILITY_GAP_DAYS;
  const daysLeft = days === Infinity ? 0 : Math.max(0, ELIGIBILITY_GAP_DAYS - days);
  return { eligible, daysLeft };
}

// ---------------- Auth middleware ----------------
function authRequired(req, res, next) {
  const header = req.headers.authorization;
  if (!header) return res.status(401).json({ error: 'No token provided' });
  const token = header.split(' ')[1];
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch (e) {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

function adminRequired(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });
  next();
}

// =========================================================
// 1) AUTH: register & login
// =========================================================
app.post('/api/auth/register', (req, res) => {
  const { name, email, password, phone, blood_group, district, age, weight } = req.body;
  if (!name || !email || !password || !blood_group || !district) {
    return res.status(400).json({ error: 'Missing required fields' });
  }
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) return res.status(409).json({ error: 'Email already registered' });

  const hashed = bcrypt.hashSync(password, 8);
  const insertUser = db.prepare(
    `INSERT INTO users (name, email, password, phone, role) VALUES (?,?,?,?,'donor')`
  );
  const info = insertUser.run(name, email, hashed, phone || '');

  db.prepare(
    `INSERT INTO donors (user_id, blood_group, district, age, weight, is_available) VALUES (?,?,?,?,?,1)`
  ).run(info.lastInsertRowid, blood_group, district, age || null, weight || null);

  const token = jwt.sign({ id: info.lastInsertRowid, name, email, role: 'donor' }, JWT_SECRET, { expiresIn: '7d' });
  res.json({ token, user: { id: info.lastInsertRowid, name, email, role: 'donor' } });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body;
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !bcrypt.compareSync(password, user.password)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  const token = jwt.sign({ id: user.id, name: user.name, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '7d' });
  res.json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
});

// =========================================================
// 2) DONOR PROFILE (self-service CRUD)
// =========================================================
app.get('/api/donors/me', authRequired, (req, res) => {
  const donor = db.prepare(
    `SELECT d.*, u.name, u.email, u.phone FROM donors d JOIN users u ON u.id = d.user_id WHERE d.user_id = ?`
  ).get(req.user.id);
  if (!donor) return res.status(404).json({ error: 'Donor profile not found' });
  res.json({ ...donor, ...computeEligibility(donor) });
});

app.put('/api/donors/me', authRequired, (req, res) => {
  const { blood_group, district, age, weight, is_available } = req.body;
  const donor = db.prepare('SELECT * FROM donors WHERE user_id = ?').get(req.user.id);
  if (!donor) return res.status(404).json({ error: 'Donor profile not found' });

  db.prepare(
    `UPDATE donors SET blood_group=?, district=?, age=?, weight=?, is_available=? WHERE user_id=?`
  ).run(
    blood_group ?? donor.blood_group,
    district ?? donor.district,
    age ?? donor.age,
    weight ?? donor.weight,
    is_available !== undefined ? (is_available ? 1 : 0) : donor.is_available,
    req.user.id
  );
  res.json({ success: true });
});

// =========================================================
// 3) SEARCH DONORS (public) - filter by blood group / district / availability
// =========================================================
app.get('/api/donors', (req, res) => {
  const { blood_group, district, available_only } = req.query;
  let query = `SELECT d.id, u.name, u.phone, d.blood_group, d.district, d.age, d.last_donation_date, d.is_available, d.total_donations
               FROM donors d JOIN users u ON u.id = d.user_id WHERE 1=1`;
  const params = [];
  if (blood_group) { query += ' AND d.blood_group = ?'; params.push(blood_group); }
  if (district) { query += ' AND d.district = ?'; params.push(district); }
  query += ' ORDER BY d.total_donations DESC';

  let donors = db.prepare(query).all(...params);
  donors = donors.map(d => ({ ...d, ...computeEligibility(d) }));
  if (available_only === 'true') donors = donors.filter(d => d.eligible);
  res.json(donors);
});

// =========================================================
// 4) BLOOD REQUESTS - create (public) & list
// =========================================================
app.post('/api/requests', (req, res) => {
  const { requester_name, contact_phone, blood_group, district, hospital, units_needed, urgency, notes } = req.body;
  if (!requester_name || !contact_phone || !blood_group || !district || !hospital) {
    return res.status(400).json({ error: 'Missing required fields' });
  }
  const info = db.prepare(
    `INSERT INTO requests (requester_name, contact_phone, blood_group, district, hospital, units_needed, urgency, notes)
     VALUES (?,?,?,?,?,?,?,?)`
  ).run(requester_name, contact_phone, blood_group, district, hospital, units_needed || 1, urgency || 'normal', notes || '');
  res.json({ id: info.lastInsertRowid, success: true });
});

app.get('/api/requests', (req, res) => {
  const { status, district } = req.query;
  let query = 'SELECT * FROM requests WHERE 1=1';
  const params = [];
  if (status) { query += ' AND status = ?'; params.push(status); }
  if (district) { query += ' AND district = ?'; params.push(district); }
  query += ' ORDER BY CASE urgency WHEN "critical" THEN 0 WHEN "urgent" THEN 1 ELSE 2 END, created_at DESC';
  res.json(db.prepare(query).all(...params));
});

// =========================================================
// 5) MATCHING ENGINE - find compatible, eligible donors for a request
// =========================================================
app.get('/api/requests/:id/matches', (req, res) => {
  const request = db.prepare('SELECT * FROM requests WHERE id = ?').get(req.params.id);
  if (!request) return res.status(404).json({ error: 'Request not found' });

  const compatibleGroups = RECIPIENT_COMPATIBILITY[request.blood_group] || [request.blood_group];
  const placeholders = compatibleGroups.map(() => '?').join(',');
  const donors = db.prepare(
    `SELECT d.id, u.name, u.phone, d.blood_group, d.district, d.last_donation_date, d.is_available, d.total_donations
     FROM donors d JOIN users u ON u.id = d.user_id
     WHERE d.blood_group IN (${placeholders})`
  ).all(...compatibleGroups);

  const matches = donors
    .map(d => ({ ...d, ...computeEligibility(d) }))
    .filter(d => d.eligible)
    .sort((a, b) => (a.district === request.district ? -1 : 0) - (b.district === request.district ? -1 : 0));

  res.json({ request, compatibleGroups, matches });
});

// =========================================================
// 6) RECORD A DONATION (fulfils a request, updates donor stats)
// =========================================================
app.post('/api/donations', (req, res) => {
  const { donor_id, request_id, units } = req.body;
  const donor = db.prepare('SELECT * FROM donors WHERE id = ?').get(donor_id);
  if (!donor) return res.status(404).json({ error: 'Donor not found' });

  const { eligible } = computeEligibility(donor);
  if (!eligible) return res.status(400).json({ error: 'Donor is not eligible yet (90-day rule or unavailable)' });

  const today = new Date().toISOString().slice(0, 10);
  const insert = db.prepare(
    `INSERT INTO donations (donor_id, request_id, units, status) VALUES (?,?,?,'completed')`
  ).run(donor_id, request_id || null, units || 1);

  db.prepare(
    `UPDATE donors SET last_donation_date = ?, total_donations = total_donations + 1 WHERE id = ?`
  ).run(today, donor_id);

  if (request_id) {
    db.prepare(`UPDATE requests SET status = 'fulfilled' WHERE id = ?`).run(request_id);
  }
  res.json({ id: insert.lastInsertRowid, success: true });
});

app.get('/api/donations/history/:donor_id', (req, res) => {
  const rows = db.prepare(
    `SELECT dn.*, r.hospital, r.blood_group AS request_blood_group
     FROM donations dn LEFT JOIN requests r ON r.id = dn.request_id
     WHERE dn.donor_id = ? ORDER BY dn.donation_date DESC`
  ).all(req.params.donor_id);
  res.json(rows);
});

// =========================================================
// 7) ADMIN - manage requests, donors, view everything
// =========================================================
app.patch('/api/admin/requests/:id/status', authRequired, adminRequired, (req, res) => {
  const { status } = req.body;
  const valid = ['pending', 'matched', 'fulfilled', 'cancelled'];
  if (!valid.includes(status)) return res.status(400).json({ error: 'Invalid status' });
  db.prepare('UPDATE requests SET status = ? WHERE id = ?').run(status, req.params.id);
  res.json({ success: true });
});

app.delete('/api/admin/donors/:id', authRequired, adminRequired, (req, res) => {
  db.prepare('DELETE FROM donors WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

app.get('/api/admin/donors', authRequired, adminRequired, (req, res) => {
  const donors = db.prepare(
    `SELECT d.*, u.name, u.email, u.phone FROM donors d JOIN users u ON u.id = d.user_id ORDER BY d.id DESC`
  ).all();
  res.json(donors.map(d => ({ ...d, ...computeEligibility(d) })));
});

// =========================================================
// 8) STATISTICS DASHBOARD - meaningful aggregated data
// =========================================================
app.get('/api/stats', (req, res) => {
  const totalDonors = db.prepare('SELECT COUNT(*) c FROM donors').get().c;
  const totalRequests = db.prepare('SELECT COUNT(*) c FROM requests').get().c;
  const pendingRequests = db.prepare(`SELECT COUNT(*) c FROM requests WHERE status='pending'`).get().c;
  const fulfilledRequests = db.prepare(`SELECT COUNT(*) c FROM requests WHERE status='fulfilled'`).get().c;
  const totalDonations = db.prepare('SELECT COUNT(*) c FROM donations').get().c;

  const byBloodGroup = db.prepare(
    `SELECT blood_group, COUNT(*) as count FROM donors GROUP BY blood_group ORDER BY count DESC`
  ).all();

  const byDistrict = db.prepare(
    `SELECT district, COUNT(*) as count FROM donors GROUP BY district ORDER BY count DESC`
  ).all();

  const allDonors = db.prepare('SELECT * FROM donors').all();
  const eligibleCount = allDonors.filter(d => computeEligibility(d).eligible).length;

  res.json({
    totalDonors, totalRequests, pendingRequests, fulfilledRequests,
    totalDonations, eligibleCount, byBloodGroup, byDistrict
  });
});

// Fallback to index.html for SPA-like navigation of static pages
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(__dirname, 'public', 'index.html'), (err) => { if (err) next(); });
});

app.listen(PORT, () => {
  console.log(`\nBlood Donation System running at http://localhost:${PORT}`);
  console.log(`Admin login -> admin@blooddonation.bd / admin123`);
  console.log(`Sample donor login -> rafiq@example.com / donor123\n`);
});
