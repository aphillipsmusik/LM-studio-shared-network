'use strict';
require('dotenv').config();

const path    = require('path');
const fs      = require('fs');
const http    = require('http');
const https   = require('https');
const express = require('express');
const { v2: WebDAV } = require('webdav-server');

const {
  initDatabase,
  getUserRecord,
  validateUser,
} = require('./users');

// ── Config ────────────────────────────────────────────────────────────────────

const PORT          = parseInt(process.env.PORT          || '8443', 10);
const HTTP_PORT     = parseInt(process.env.HTTP_PORT     || '8080', 10);
const STORAGE_PATH  = process.env.STORAGE_PATH  || path.join(__dirname, '..', 'storage');
const DB_PATH       = process.env.DB_PATH       || path.join(__dirname, '..', 'data', 'users.db');
const SSL_CERT      = process.env.SSL_CERT;
const SSL_KEY       = process.env.SSL_KEY;
const REALM         = process.env.REALM         || 'LM Studio Cloud Drive';
const USE_HTTPS     = process.env.USE_HTTPS     !== 'false';
const REDIRECT_HTTP = process.env.REDIRECT_HTTP === 'true';

// ── Startup ───────────────────────────────────────────────────────────────────

fs.mkdirSync(STORAGE_PATH, { recursive: true });
initDatabase(DB_PATH);

console.log(`[config] storage  → ${STORAGE_PATH}`);
console.log(`[config] database → ${DB_PATH}`);

// ── WebDAV: Custom HTTP Authentication ───────────────────────────────────────
//   Implements webdav-server v2's IHTTPAuthentication interface.

const httpAuthentication = {
  askForAuthentication() {
    return { 'WWW-Authenticate': `Basic realm="${REALM}"` };
  },

  getUser(ctx, userManager, callback) {
    const authHeader = ctx.request.headers['authorization'] || '';
    if (!authHeader.startsWith('Basic ')) {
      return callback(new Error('Missing or invalid Authorization header'));
    }

    const decoded  = Buffer.from(authHeader.slice(6), 'base64').toString('utf8');
    const colonIdx = decoded.indexOf(':');
    if (colonIdx === -1) return callback(new Error('Malformed credentials'));

    const username = decoded.slice(0, colonIdx);
    const password = decoded.slice(colonIdx + 1);

    userManager.getUserByNamePassword(username, password, callback);
  },
};

// ── WebDAV: SQLite-backed User Manager ───────────────────────────────────────
//   Implements webdav-server v2's IUserManager interface.

const userManager = {
  getDefaultUser(callback) {
    callback(null, {
      uid: 'anonymous', username: 'anonymous',
      isAdministrator: false, isDefaultUser: true,
    });
  },

  getUserByName(name, callback) {
    const row = getUserRecord(name);
    if (!row) return callback(new Error(`User '${name}' not found`));
    callback(null, {
      uid: String(row.id), username: row.username,
      isAdministrator: row.is_admin === 1, isDefaultUser: false,
    });
  },

  getUserByNamePassword(name, password, callback) {
    validateUser(name, password)
      .then(valid => {
        if (!valid) return callback(new Error('Invalid credentials'));
        const row = getUserRecord(name);
        if (!row) return callback(new Error('User record missing after validation'));
        callback(null, {
          uid: String(row.id), username: row.username,
          isAdministrator: row.is_admin === 1, isDefaultUser: false,
        });
      })
      .catch(err => callback(err));
  },
};

// ── WebDAV: Privilege Manager ─────────────────────────────────────────────────
//   Authenticated (non-default) users get full read/write access to everything.

const privilegeManager = {
  can(fullPath, user, right, callback) {
    callback(null, !user.isDefaultUser);
  },
};

// ── WebDAV Server ─────────────────────────────────────────────────────────────

const webdavServer = new WebDAV.WebDAVServer({
  httpAuthentication,
  userManager,
  privilegeManager,
  requireAuthentification: true,   // intentional spelling in webdav-server package
});

webdavServer.setFileSystem('/', new WebDAV.PhysicalFileSystem(STORAGE_PATH), () => {
  console.log(`[dav]   filesystem '/'  →  ${STORAGE_PATH}`);

  // ── Express app wrapping the WebDAV handler ──────────────────────────────
  const app = express();

  // Windows WebDAV compatibility header
  app.use((req, res, next) => {
    res.setHeader('MS-Author-Via', 'DAV');
    next();
  });

  app.use(WebDAV.extensions.express('/', webdavServer));

  // ── Start HTTPS (or HTTP) server ─────────────────────────────────────────
  if (USE_HTTPS) {
    if (!SSL_CERT || !SSL_KEY) {
      console.error('[error] USE_HTTPS=true but SSL_CERT / SSL_KEY are not set.');
      console.error('        Run  node setup.js  to generate self-signed certificates.');
      console.error('        Or set  USE_HTTPS=false  for local plain-HTTP testing.');
      process.exit(1);
    }

    let certData, keyData;
    try {
      certData = fs.readFileSync(SSL_CERT);
      keyData  = fs.readFileSync(SSL_KEY);
    } catch (err) {
      console.error(`[error] Could not read TLS files: ${err.message}`);
      process.exit(1);
    }

    https.createServer({ cert: certData, key: keyData }, app)
      .listen(PORT, '0.0.0.0', () => {
        console.log(`[https] listening on port ${PORT}`);
        printInstructions(true, PORT);
      });

    if (REDIRECT_HTTP) {
      http.createServer((req, res) => {
        const host = (req.headers.host || 'localhost').replace(/:.*$/, '');
        res.writeHead(301, { Location: `https://${host}:${PORT}${req.url}` });
        res.end();
      }).listen(HTTP_PORT, '0.0.0.0', () => {
        console.log(`[http]  HTTP→HTTPS redirect on port ${HTTP_PORT}`);
      });
    }

  } else {
    http.createServer(app).listen(PORT, '0.0.0.0', () => {
      console.log(`[http]  listening on port ${PORT}`);
      console.warn('[warn]  Running without TLS — for local/dev use only.');
      console.warn('[warn]  Windows requires a registry change for Basic Auth over HTTP:');
      console.warn('[warn]    HKLM\\SYSTEM\\CurrentControlSet\\Services\\WebClient\\Parameters');
      console.warn('[warn]    BasicAuthLevel = REG_DWORD = 2');
      printInstructions(false, PORT);
    });
  }
});

function printInstructions(isHttps, port) {
  const proto = isHttps ? 'https' : 'http';
  console.log('\n──────────────────────────────────────────────────────────────');
  console.log('  Map this drive on Windows (PowerShell, run as Administrator):');
  console.log(`    .\\client\\mount-drive.ps1 -ServerUrl "${proto}://<your-server-ip>:${port}"`);
  console.log('──────────────────────────────────────────────────────────────\n');
}
