const express = require('express');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');
const { promisify } = require('util');
const { DatabaseSync } = require('node:sqlite');
const app = express();
const PORT = process.env.PORT || 3000;
const SESSION_COOKIE = 'hospital_session';
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const PASSWORD_KEY_LENGTH = 64;
const scrypt = promisify(crypto.scrypt);
const sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret || Buffer.byteLength(sessionSecret) < 32) {
  throw new Error('SESSION_SECRET must contain at least 32 characters');
}
if (!process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD) {
  throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD are required to bootstrap the first admin');
}
if (process.env.ADMIN_PASSWORD.length < 12) {
  throw new Error('ADMIN_PASSWORD must contain at least 12 characters');
}
process.umask(0o077);
const dataDirectory = process.env.DATA_DIR || path.join(__dirname, 'data');
fs.mkdirSync(dataDirectory, { recursive: true });
const database = new DatabaseSync(path.join(dataDirectory, 'hospital.sqlite'));
database.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    role TEXT NOT NULL CHECK (role IN ('admin', 'staff', 'clinician', 'nurse')),
    password_salt TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS sessions_expiry_idx ON sessions(expires_at);
`);

function migrateUserRoles() {
  const schema = database.prepare(
    "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'"
  ).get();
  if (schema.sql.includes("'clinician'") && schema.sql.includes("'nurse'")) {
    return;
  }

  database.exec('PRAGMA foreign_keys = OFF; BEGIN IMMEDIATE;');
  try {
    database.exec(`
      CREATE TABLE users_migrated (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        role TEXT NOT NULL CHECK (role IN ('admin', 'staff', 'clinician', 'nurse')),
        password_salt TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      INSERT INTO users_migrated (id, name, email, role, password_salt, password_hash, created_at)
      SELECT id, name, email, role, password_salt, password_hash, created_at FROM users;
      CREATE TABLE sessions_migrated (
        token_hash TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users_migrated(id) ON DELETE CASCADE,
        expires_at INTEGER NOT NULL
      );
      INSERT INTO sessions_migrated (token_hash, user_id, expires_at)
      SELECT token_hash, user_id, expires_at FROM sessions;
      DROP TABLE sessions;
      DROP TABLE users;
      ALTER TABLE users_migrated RENAME TO users;
      ALTER TABLE sessions_migrated RENAME TO sessions;
      CREATE INDEX sessions_expiry_idx ON sessions(expires_at);
      COMMIT;
    `);
  } catch (error) {
    database.exec('ROLLBACK;');
    throw error;
  } finally {
    database.exec('PRAGMA foreign_keys = ON;');
  }
}

migrateUserRoles();
app.use(express.json({ limit: '20kb' }));
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

// Fictional demonstration records only. Do not store real patient information.
const patients = [
  { id: 1, patientCode: 'DEMO-001', name: 'Alex Sample', age: 34, sex: 'Other' },
  { id: 2, patientCode: 'DEMO-002', name: 'Jordan Example', age: 28, sex: 'Other' }
];
const appointments = [
  { id: 1, patientCode: 'DEMO-001', department: 'General Consultation', date: '2026-12-10', status: 'Scheduled' }
];
const encounters = [];
let nextPatientId = 3;
let nextPatientNumber = 3;
let nextAppointmentId = 2;
let nextEncounterId = 1;
const departments = ['General Consultation', 'Maternity', 'Laboratory', 'Paediatrics'];

app.use(express.static(path.join(__dirname, 'public')));

app.get('/', (_req, res) => res.status(200).json({
  service: 'HopeCare Hospital Patient Management System',
  message: 'Application is running. Open /index.html for the demo dashboard.',
  host: os.hostname()
}));
app.get('/health', (_req, res) => res.status(200).json({
  status: 'healthy', service: 'hospital-patient-management'
}));

function normalizedEmail(email) {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

function validEmail(email) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function safeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role === 'staff' ? 'clinician' : user.role,
    createdAt: user.created_at
  };
}

async function hashPassword(password, salt) {
  return (await scrypt(password, salt, PASSWORD_KEY_LENGTH)).toString('hex');
}

function sessionHash(token) {
  return crypto.createHmac('sha256', sessionSecret).update(token).digest('hex');
}

function cookieToken(req) {
  const cookies = (req.headers.cookie || '').split(';');
  const entry = cookies.find(cookie => cookie.trim().startsWith(`${SESSION_COOKIE}=`));
  if (!entry) return null;
  const token = entry.trim().slice(SESSION_COOKIE.length + 1);
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

function setSessionCookie(res, token) {
  const attributes = [
    `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${SESSION_TTL_MS / 1000}`
  ];
  if (process.env.COOKIE_SECURE === 'true' ||
      (process.env.COOKIE_SECURE !== 'false' && process.env.NODE_ENV === 'production')) {
    attributes.push('Secure');
  }
  res.set('Set-Cookie', attributes.join('; '));
}

function clearSessionCookie(res) {
  const attributes = [`${SESSION_COOKIE}=`, 'Path=/', 'HttpOnly', 'SameSite=Strict', 'Max-Age=0'];
  if (process.env.COOKIE_SECURE === 'true' ||
      (process.env.COOKIE_SECURE !== 'false' && process.env.NODE_ENV === 'production')) {
    attributes.push('Secure');
  }
  res.set('Set-Cookie', attributes.join('; '));
}

function authenticate(req, res, next) {
  const token = cookieToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  const tokenDigest = sessionHash(token);
  const session = database.prepare(`
    SELECT users.id, users.name, users.email, users.role, users.created_at, sessions.expires_at
    FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ?
  `).get(tokenDigest);
  if (!session || session.expires_at <= Date.now()) {
    if (session) database.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenDigest);
    return res.status(401).json({ error: 'Session expired. Please sign in again.' });
  }
  req.user = safeUser(session);
  return next();
}

function requireAdmin(req, res, next) {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Administrator access required' });
  }
  return next();
}

function requireRoles(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Your account does not have permission for this action' });
    }
    return next();
  };
}

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

app.post('/api/auth/login', asyncRoute(async (req, res) => {
  const email = normalizedEmail(req.body && req.body.email);
  const password = req.body && req.body.password;
  if (!validEmail(email) || typeof password !== 'string' || password.length > 128) {
    return res.status(400).json({ error: 'Email and password are required' });
  }
  const user = database.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user) {
    await hashPassword(password, crypto.randomBytes(16).toString('hex'));
    return res.status(401).json({ error: 'Invalid email or password' });
  }
  const calculatedHash = await hashPassword(password, user.password_salt);
  const expectedHash = Buffer.from(user.password_hash, 'hex');
  const actualHash = Buffer.from(calculatedHash, 'hex');
  if (expectedHash.length !== actualHash.length ||
      !crypto.timingSafeEqual(expectedHash, actualHash)) {
    return res.status(401).json({ error: 'Invalid email or password' });
  }

  const token = crypto.randomBytes(32).toString('base64url');
  const expiresAt = Date.now() + SESSION_TTL_MS;
  database.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
  database.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
    .run(sessionHash(token), user.id, expiresAt);
  setSessionCookie(res, token);
  return res.status(200).json({ user: safeUser(user) });
}));

app.post('/api/auth/logout', (req, res) => {
  const token = cookieToken(req);
  if (token) {
    database.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sessionHash(token));
  }
  clearSessionCookie(res);
  return res.status(200).json({ loggedOut: true });
});

app.get('/api/auth/me', authenticate, (req, res) => res.status(200).json({ user: req.user }));
app.use('/api', authenticate);

app.get('/api/users', requireAdmin, (_req, res) => {
  const users = database.prepare(`
    SELECT id, name, email, role, created_at FROM users ORDER BY id
  `).all();
  return res.status(200).json(users.map(safeUser));
});

app.post('/api/users', requireAdmin, asyncRoute(async (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const email = normalizedEmail(req.body && req.body.email);
  const password = req.body && req.body.password;
  const role = req.body && req.body.role;
  if (!name || name.length > 80 || !validEmail(email) ||
      typeof password !== 'string' || password.length < 12 || password.length > 128 ||
      !['admin', 'nurse', 'clinician'].includes(role)) {
    return res.status(400).json({
      error: 'Name (1-80 characters), valid email, password (12-128 characters), and admin, nurse, or clinician role are required'
    });
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = await hashPassword(password, salt);
  if (database.prepare('SELECT id FROM users WHERE email = ?').get(email)) {
    return res.status(409).json({ error: 'A user with that email already exists' });
  }
  const result = database.prepare(`
    INSERT INTO users (name, email, role, password_salt, password_hash)
    VALUES (?, ?, ?, ?, ?)
  `).run(name, email, role, salt, passwordHash);
  const user = database.prepare(`
    SELECT id, name, email, role, created_at FROM users WHERE id = ?
  `).get(Number(result.lastInsertRowid));
  return res.status(201).json(safeUser(user));
}));

app.delete('/api/users/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) {
    return res.status(400).json({ error: 'A valid user id is required' });
  }
  const user = database.prepare('SELECT id, role FROM users WHERE id = ?').get(id);
  if (!user) {
    return res.status(404).json({ error: 'User not found' });
  }
  if (id === req.user.id) {
    return res.status(400).json({ error: 'You cannot delete your own account' });
  }
  if (user.role === 'admin') {
    const adminCount = database.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin'").get().count;
    if (adminCount <= 1) {
      return res.status(409).json({ error: 'The last administrator cannot be deleted' });
    }
  }
  database.prepare('DELETE FROM users WHERE id = ?').run(id);
  return res.status(200).json({ deleted: true });
});

app.get('/api/patients', (_req, res) => res.status(200).json(patients));
function validPatientDetails(body) {
  const { name, age, sex } = body || {};
  return typeof name === 'string' && Boolean(name.trim()) && name.trim().length <= 80 &&
    Number.isInteger(age) && age >= 0 && age <= 120 &&
    typeof sex === 'string' && Boolean(sex.trim());
}

function findPatient(patientCode) {
  return patients.find(patient => patient.patientCode === patientCode);
}

function validAppointmentDetails(body) {
  const { patientCode, department, date } = body || {};
  const parsedDate = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? new Date(`${date}T00:00:00.000Z`)
    : null;
  const validDate = parsedDate && !Number.isNaN(parsedDate.getTime()) &&
    parsedDate.toISOString().slice(0, 10) === date;
  return typeof patientCode === 'string' && Boolean(findPatient(patientCode)) &&
    typeof department === 'string' && Boolean(department.trim()) &&
    Boolean(validDate);
}

app.post('/api/patients', (req, res) => {
  const { name, age, sex } = req.body || {};
  if (!validPatientDetails(req.body)) {
    return res.status(400).json({ error: 'Valid name (up to 80 characters), age (0-120), and sex are required' });
  }
  const patient = {
    id: nextPatientId++,
    patientCode: `DEMO-${String(nextPatientNumber++).padStart(3, '0')}`,
    name: name.trim(), age, sex: sex.trim()
  };
  patients.push(patient);
  return res.status(201).json(patient);
});

app.patch('/api/patients/:patientCode', (req, res) => {
  const patient = findPatient(req.params.patientCode);
  if (!patient) {
    return res.status(404).json({ error: 'Patient not found' });
  }
  if (!validPatientDetails(req.body)) {
    return res.status(400).json({ error: 'Valid name (up to 80 characters), age (0-120), and sex are required' });
  }
  patient.name = req.body.name.trim();
  patient.age = req.body.age;
  patient.sex = req.body.sex.trim();
  return res.status(200).json(patient);
});

app.delete('/api/patients/:patientCode', (req, res) => {
  const patientIndex = patients.findIndex(patient => patient.patientCode === req.params.patientCode);
  if (patientIndex === -1) {
    return res.status(404).json({ error: 'Patient not found' });
  }
  const patient = patients[patientIndex];
  patients.splice(patientIndex, 1);
  const removedAppointments = appointments.filter(appointment => appointment.patientCode === patient.patientCode).length;
  for (let index = appointments.length - 1; index >= 0; index--) {
    if (appointments[index].patientCode === patient.patientCode) {
      appointments.splice(index, 1);
    }
  }
  const removedEncounters = encounters.filter(encounter => encounter.patientCode === patient.patientCode).length;
  for (let index = encounters.length - 1; index >= 0; index--) {
    if (encounters[index].patientCode === patient.patientCode) {
      encounters.splice(index, 1);
    }
  }
  return res.status(200).json({ deleted: true, removedAppointments, removedEncounters });
});

app.get('/api/appointments', (_req, res) => res.status(200).json(appointments));
app.post('/api/appointments', (req, res) => {
  const { patientCode, department, date } = req.body || {};
  if (!validAppointmentDetails(req.body)) {
    return res.status(400).json({ error: 'patientCode, department and date (YYYY-MM-DD) are required' });
  }
  const appointment = {
    id: nextAppointmentId++, patientCode, department: department.trim(), date, status: 'Scheduled'
  };
  appointments.push(appointment);
  return res.status(201).json(appointment);
});

app.patch('/api/appointments/:id', (req, res) => {
  const id = Number(req.params.id);
  const appointment = appointments.find(item => item.id === id);
  if (!Number.isSafeInteger(id) || !appointment) {
    return res.status(404).json({ error: 'Appointment not found' });
  }
  if (!validAppointmentDetails(req.body)) {
    return res.status(400).json({ error: 'patientCode, department and date (YYYY-MM-DD) are required' });
  }
  appointment.patientCode = req.body.patientCode;
  appointment.department = req.body.department.trim();
  appointment.date = req.body.date;
  return res.status(200).json(appointment);
});

app.delete('/api/appointments/:id', (req, res) => {
  const id = Number(req.params.id);
  const appointmentIndex = appointments.findIndex(appointment => appointment.id === id);
  if (!Number.isSafeInteger(id) || appointmentIndex === -1) {
    return res.status(404).json({ error: 'Appointment not found' });
  }
  appointments.splice(appointmentIndex, 1);
  return res.status(200).json({ deleted: true });
});

function findEncounter(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0
    ? encounters.find(encounter => encounter.id === id)
    : undefined;
}

function encounterStatus(encounter) {
  const pendingOrders = encounter.orders.filter(order => order.status === 'Ordered').length;
  const administeredOrders = encounter.orders.filter(order => order.status === 'Administered').length;
  if (pendingOrders && administeredOrders) {
    return 'Medication in progress';
  }
  if (administeredOrders) {
    return 'Medication administered';
  }
  if (pendingOrders) {
    return 'Medication ordered';
  }
  return encounter.triage ? 'Awaiting clinician review' : 'Awaiting triage';
}

function publicEncounter(encounter) {
  return { ...encounter, status: encounterStatus(encounter) };
}

function recordEncounterEvent(encounter, type, message, user) {
  const event = {
    id: encounter.timeline.length + 1,
    type,
    message,
    author: user.name,
    role: user.role,
    createdAt: new Date().toISOString()
  };
  encounter.timeline.push(event);
  return event;
}

app.get('/api/encounters', (_req, res) => {
  return res.status(200).json(encounters.map(publicEncounter));
});

app.post('/api/encounters', requireRoles('admin', 'nurse'), (req, res) => {
  const patientCode = typeof req.body?.patientCode === 'string' ? req.body.patientCode : '';
  const arrivalNote = typeof req.body?.arrivalNote === 'string' ? req.body.arrivalNote.trim() : '';
  if (!findPatient(patientCode) || arrivalNote.length > 1000) {
    return res.status(400).json({ error: 'A valid patient and arrival note (up to 1000 characters) are required' });
  }
  const encounter = {
    id: nextEncounterId++,
    patientCode,
    createdAt: new Date().toISOString(),
    triage: null,
    orders: [],
    timeline: []
  };
  recordEncounterEvent(
    encounter,
    'check-in',
    arrivalNote ? `Patient checked in. ${arrivalNote}` : 'Patient checked in.',
    req.user
  );
  encounters.unshift(encounter);
  return res.status(201).json(publicEncounter(encounter));
});

app.patch('/api/encounters/:id/triage', requireRoles('admin', 'nurse'), (req, res) => {
  const encounter = findEncounter(req.params.id);
  if (!encounter) {
    return res.status(404).json({ error: 'Encounter not found' });
  }
  const { temperatureC, bloodPressure, pulseBpm, oxygenSaturation, notes } = req.body || {};
  if (!Number.isFinite(temperatureC) || temperatureC < 30 || temperatureC > 45 ||
      typeof bloodPressure !== 'string' || !/^\d{2,3}\/\d{2,3}$/.test(bloodPressure) ||
      !Number.isInteger(pulseBpm) || pulseBpm < 20 || pulseBpm > 250 ||
      !Number.isInteger(oxygenSaturation) || oxygenSaturation < 50 || oxygenSaturation > 100 ||
      (notes !== undefined && (typeof notes !== 'string' || notes.length > 1000))) {
    return res.status(400).json({ error: 'Valid demo observations and nursing notes (up to 1000 characters) are required' });
  }
  const nursingNotes = (notes || '').trim();
  encounter.triage = {
    temperatureC,
    bloodPressure,
    pulseBpm,
    oxygenSaturation,
    notes: nursingNotes,
    recordedBy: req.user.name,
    recordedAt: new Date().toISOString()
  };
  const summary = `Triage observations recorded: ${temperatureC} °C, BP ${bloodPressure}, pulse ${pulseBpm}, SpO2 ${oxygenSaturation}%.`;
  recordEncounterEvent(
    encounter,
    'triage',
    nursingNotes ? `${summary} Note: ${nursingNotes}` : summary,
    req.user
  );
  return res.status(200).json(publicEncounter(encounter));
});

app.post('/api/encounters/:id/notes', requireRoles('admin', 'nurse', 'clinician'), (req, res) => {
  const encounter = findEncounter(req.params.id);
  if (!encounter) {
    return res.status(404).json({ error: 'Encounter not found' });
  }
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  if (!message || message.length > 1000) {
    return res.status(400).json({ error: 'A handoff message (1-1000 characters) is required' });
  }
  recordEncounterEvent(encounter, 'handoff', message, req.user);
  return res.status(201).json(publicEncounter(encounter));
});

app.post('/api/encounters/:id/orders', requireRoles('admin', 'clinician'), (req, res) => {
  const encounter = findEncounter(req.params.id);
  if (!encounter) {
    return res.status(404).json({ error: 'Encounter not found' });
  }
  if (!encounter.triage) {
    return res.status(409).json({ error: 'Nurse triage must be recorded before a clinician adds a medication order' });
  }
  const fields = ['medication', 'dose', 'route', 'frequency'];
  const orderDetails = {};
  for (const field of fields) {
    const value = typeof req.body?.[field] === 'string' ? req.body[field].trim() : '';
    if (!value || value.length > 100) {
      return res.status(400).json({ error: 'Medication, dose, route, and frequency are required (up to 100 characters each)' });
    }
    orderDetails[field] = value;
  }
  const order = {
    id: encounter.orders.length + 1,
    ...orderDetails,
    status: 'Ordered',
    orderedBy: req.user.name,
    orderedAt: new Date().toISOString()
  };
  encounter.orders.push(order);
  recordEncounterEvent(
    encounter,
    'medication-order',
    `Medication order recorded: ${order.medication}, ${order.dose}, ${order.route}, ${order.frequency}.`,
    req.user
  );
  return res.status(201).json(publicEncounter(encounter));
});

app.post('/api/encounters/:id/orders/:orderId/administer', requireRoles('admin', 'nurse'), (req, res) => {
  const encounter = findEncounter(req.params.id);
  if (!encounter) {
    return res.status(404).json({ error: 'Encounter not found' });
  }
  const orderId = Number(req.params.orderId);
  const order = encounter.orders.find(item => item.id === orderId);
  if (!Number.isSafeInteger(orderId) || !order) {
    return res.status(404).json({ error: 'Medication order not found' });
  }
  if (order.status !== 'Ordered') {
    return res.status(409).json({ error: 'This medication order has already been processed' });
  }
  const note = typeof req.body?.note === 'string' ? req.body.note.trim() : '';
  if (note.length > 500) {
    return res.status(400).json({ error: 'Administration note must be 500 characters or fewer' });
  }
  order.status = 'Administered';
  order.administeredBy = req.user.name;
  order.administeredAt = new Date().toISOString();
  recordEncounterEvent(
    encounter,
    'medication-administered',
    `${order.medication} administration recorded by nursing.${note ? ` Note: ${note}` : ''}`,
    req.user
  );
  return res.status(200).json(publicEncounter(encounter));
});

app.get('/api/services/summary', (_req, res) => res.status(200).json({
  serviceStatus: 'Operational',
  registeredPatients: patients.length,
  scheduledAppointments: appointments.filter(a => a.status === 'Scheduled').length,
  departments
}));

async function bootstrapAdmin() {
  const email = normalizedEmail(process.env.ADMIN_EMAIL);
  const password = process.env.ADMIN_PASSWORD;
  const name = (process.env.ADMIN_NAME || 'Hospital Administrator').trim();
  if (!validEmail(email) || !name || name.length > 80 || password.length > 128) {
    throw new Error('ADMIN_EMAIL, ADMIN_NAME, or ADMIN_PASSWORD is invalid');
  }
  const existing = database.prepare('SELECT role FROM users WHERE email = ?').get(email);
  if (existing) {
    if (existing.role !== 'admin') {
      throw new Error('ADMIN_EMAIL belongs to a non-admin user');
    }
    return;
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = await hashPassword(password, salt);
  database.prepare(`
    INSERT INTO users (name, email, role, password_salt, password_hash)
    VALUES (?, ?, 'admin', ?, ?)
  `).run(name, email, salt, passwordHash);
}

app.use((error, _req, res, next) => {
  console.error('Request failed:', error);
  if (res.headersSent) return next(error);
  return res.status(500).json({ error: 'Internal server error' });
});

async function start() {
  await bootstrapAdmin();
  database.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Hospital system listening on ${PORT}`);
  });
  const shutdown = () => server.close(() => {
    database.close();
    process.exit(0);
  });
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

start().catch(error => {
  console.error('Failed to start hospital system:', error);
  database.close();
  process.exitCode = 1;
});
