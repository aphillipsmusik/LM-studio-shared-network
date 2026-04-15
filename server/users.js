'use strict';

const bcrypt = require('bcrypt');
const SALT_ROUNDS = 12;

let db = null;

function initDatabase(dbPath) {
  const Database = require('better-sqlite3');
  const path = require('path');
  const fs   = require('fs');
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  db = new Database(dbPath);
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      username     TEXT    UNIQUE NOT NULL,
      password_hash TEXT   NOT NULL,
      is_admin     INTEGER NOT NULL DEFAULT 0,
      active       INTEGER NOT NULL DEFAULT 1,
      created_at   DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
  return db;
}

function getDb() {
  if (!db) throw new Error('Database not initialised. Call initDatabase() first.');
  return db;
}

// ── Read ──────────────────────────────────────────────────────────────────────

function getUserRecord(username) {
  return getDb()
    .prepare('SELECT * FROM users WHERE username = ? AND active = 1')
    .get(username);
}

function listUsers() {
  return getDb()
    .prepare('SELECT id, username, is_admin, active, created_at FROM users ORDER BY username')
    .all();
}

function userCount() {
  return getDb()
    .prepare('SELECT COUNT(*) AS count FROM users WHERE active = 1')
    .get().count;
}

// ── Write ─────────────────────────────────────────────────────────────────────

async function addUser(username, password, isAdmin = false) {
  if (!/^[a-zA-Z0-9_.\-]{2,64}$/.test(username)) {
    throw new Error('Username must be 2–64 characters (letters, numbers, _ . -)');
  }
  if (password.length < 8) {
    throw new Error('Password must be at least 8 characters');
  }
  const hash = await bcrypt.hash(password, SALT_ROUNDS);
  getDb()
    .prepare('INSERT INTO users (username, password_hash, is_admin) VALUES (?, ?, ?)')
    .run(username, hash, isAdmin ? 1 : 0);
}

async function changePassword(username, newPassword) {
  if (newPassword.length < 8) throw new Error('Password must be at least 8 characters');
  const hash = await bcrypt.hash(newPassword, SALT_ROUNDS);
  const result = getDb()
    .prepare('UPDATE users SET password_hash = ? WHERE username = ?')
    .run(hash, username);
  if (result.changes === 0) throw new Error(`User '${username}' not found`);
}

function removeUser(username) {
  const result = getDb()
    .prepare('UPDATE users SET active = 0 WHERE username = ?')
    .run(username);
  if (result.changes === 0) throw new Error(`User '${username}' not found`);
}

// ── Auth ──────────────────────────────────────────────────────────────────────

async function validateUser(username, password) {
  const user = getUserRecord(username);
  if (!user) return false;
  return bcrypt.compare(password, user.password_hash);
}

module.exports = {
  initDatabase,
  getUserRecord,
  listUsers,
  userCount,
  addUser,
  changePassword,
  removeUser,
  validateUser,
};
