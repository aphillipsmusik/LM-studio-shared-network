#!/usr/bin/env node
'use strict';
require('dotenv').config();

const path     = require('path');
const fs       = require('fs');
const readline = require('readline');
const { initDatabase, addUser, userCount } = require('./users');

const ROOT        = path.join(__dirname, '..');
const DATA_DIR    = path.join(ROOT, 'data');
const STORAGE_DIR = path.join(ROOT, 'storage');
const CERTS_DIR   = path.join(DATA_DIR, 'certs');
const DB_PATH     = process.env.DB_PATH  || path.join(DATA_DIR, 'users.db');
const CERT_PATH   = process.env.SSL_CERT || path.join(CERTS_DIR, 'cert.pem');
const KEY_PATH    = process.env.SSL_KEY  || path.join(CERTS_DIR, 'key.pem');
const HOSTNAME    = process.env.HOSTNAME || 'localhost';

async function main() {
  console.log('\n════════════════════════════════════════════════════');
  console.log('  LM Studio Cloud Drive  —  First-time Setup');
  console.log('════════════════════════════════════════════════════\n');

  // Create directories
  for (const d of [DATA_DIR, STORAGE_DIR, CERTS_DIR]) {
    fs.mkdirSync(d, { recursive: true });
  }
  initDatabase(DB_PATH);

  // ── 1. TLS certificate ────────────────────────────────────────────────────
  if (!fs.existsSync(CERT_PATH) || !fs.existsSync(KEY_PATH)) {
    console.log('Generating self-signed TLS certificate…');
    try {
      const selfsigned = require('selfsigned');
      const pems = selfsigned.generate(
        [
          { name: 'commonName',       value: HOSTNAME },
          { name: 'organizationName', value: 'LM Studio Cloud Drive' },
        ],
        {
          algorithm:  'sha256',
          days:       3650,
          keySize:    2048,
          extensions: [
            {
              name:     'subjectAltName',
              altNames: [
                { type: 2, value: HOSTNAME },
                { type: 2, value: 'localhost' },
                { type: 7, ip: '127.0.0.1' },
              ],
            },
          ],
        }
      );
      fs.writeFileSync(CERT_PATH, pems.cert,    { mode: 0o644 });
      fs.writeFileSync(KEY_PATH,  pems.private, { mode: 0o600 });
      console.log(`✓  Certificate → ${CERT_PATH}`);
      console.log(`✓  Private key → ${KEY_PATH}\n`);
    } catch (err) {
      console.error('✗  Certificate generation failed:', err.message);
      console.error('   Run  npm install  inside the server/ directory first.');
      process.exit(1);
    }
  } else {
    console.log(`✓  TLS certificates already exist at ${CERTS_DIR}\n`);
  }

  // ── 2. First admin user ───────────────────────────────────────────────────
  if (userCount() === 0) {
    console.log('No users found. Create the first admin account:\n');
    const username = await ask('  Admin username : ');
    const password = await ask('  Admin password  (min 8 chars): ', true);
    const confirm  = await ask('  Confirm password: ', true);

    if (password !== confirm) {
      console.error('\n✗  Passwords do not match. Re-run setup.\n');
      process.exit(1);
    }

    try {
      await addUser(username, password, true);
      console.log(`\n✓  Admin '${username}' created.\n`);
    } catch (err) {
      console.error('\n✗  Failed to create user:', err.message);
      process.exit(1);
    }
  } else {
    console.log('✓  Users already exist — skipping admin creation.\n');
  }

  // ── 3. Write .env if missing ──────────────────────────────────────────────
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) {
    const lines = [
      `PORT=8443`,
      `HTTP_PORT=8080`,
      `USE_HTTPS=true`,
      `REDIRECT_HTTP=true`,
      `SSL_CERT=${CERT_PATH}`,
      `SSL_KEY=${KEY_PATH}`,
      `DB_PATH=${DB_PATH}`,
      `STORAGE_PATH=${STORAGE_DIR}`,
      `REALM=LM Studio Cloud Drive`,
      ``,
    ];
    fs.writeFileSync(envPath, lines.join('\n'));
    console.log(`✓  .env written to ${envPath}\n`);
  }

  console.log('════════════════════════════════════════════════════');
  console.log('  Setup complete! Next steps:\n');
  console.log('    1. Start the server:');
  console.log('         cd server && npm start\n');
  console.log('    2. Add more users:');
  console.log('         cd server && node manage-users.js add <username>\n');
  console.log('    3. On each Windows client, run:');
  console.log('         .\\client\\install.bat');
  console.log('════════════════════════════════════════════════════\n');
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function ask(question, hidden = false) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

    if (hidden && process.stdout.isTTY) {
      process.stdout.write(question);
      let value = '';
      process.stdin.setRawMode(true);
      process.stdin.resume();
      process.stdin.setEncoding('utf8');
      const handler = (char) => {
        if (char === '\r' || char === '\n') {
          process.stdin.setRawMode(false);
          process.stdin.pause();
          process.stdin.removeListener('data', handler);
          process.stdout.write('\n');
          rl.close();
          resolve(value);
        } else if (char === '\u0003') {
          process.exit();
        } else if (char === '\u007f') {
          if (value.length > 0) {
            value = value.slice(0, -1);
            process.stdout.clearLine(0);
            process.stdout.cursorTo(0);
            process.stdout.write(question + '*'.repeat(value.length));
          }
        } else {
          value += char;
          process.stdout.write('*');
        }
      };
      process.stdin.on('data', handler);
    } else {
      rl.question(question, (answer) => { rl.close(); resolve(answer); });
    }
  });
}

main().catch(err => {
  console.error('Fatal:', err.message);
  process.exit(1);
});
