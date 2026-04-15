#!/usr/bin/env node
'use strict';
require('dotenv').config();

const path     = require('path');
const readline = require('readline');
const { initDatabase, addUser, removeUser, listUsers, changePassword } = require('./users');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'users.db');
initDatabase(DB_PATH);

const [,, command, ...args] = process.argv;

async function main() {
  switch (command) {
    case 'add': {
      const username = args.find(a => !a.startsWith('--'));
      if (!username) { usage(); process.exit(1); }
      const isAdmin = args.includes('--admin');
      const password = await prompt(`Password for '${username}': `, true);
      await addUser(username, password, isAdmin);
      console.log(`✓  User '${username}' added${isAdmin ? ' (admin)' : ''}.`);
      break;
    }

    case 'remove': {
      const [username] = args;
      if (!username) { usage(); process.exit(1); }
      removeUser(username);
      console.log(`✓  User '${username}' removed.`);
      break;
    }

    case 'passwd': {
      const [username] = args;
      if (!username) { usage(); process.exit(1); }
      const password = await prompt(`New password for '${username}': `, true);
      await changePassword(username, password);
      console.log(`✓  Password for '${username}' updated.`);
      break;
    }

    case 'list': {
      const users = listUsers();
      if (users.length === 0) {
        console.log('No users. Create one with:  node manage-users.js add <username>');
      } else {
        console.log(`\n${'Username'.padEnd(26)} ${'Admin'.padEnd(7)} ${'Active'.padEnd(8)} Created`);
        console.log('─'.repeat(64));
        for (const u of users) {
          console.log(
            `${u.username.padEnd(26)} ${(u.is_admin ? 'yes' : 'no').padEnd(7)} ${(u.active ? 'yes' : 'no').padEnd(8)} ${u.created_at}`
          );
        }
        const active = users.filter(u => u.active).length;
        console.log(`\n  ${active} active user(s) total.\n`);
      }
      break;
    }

    default:
      usage();
      process.exit(1);
  }
}

function usage() {
  console.log(`
Usage: node manage-users.js <command> [options]

Commands:
  add <username> [--admin]   Add a new user (prompts for password)
  remove <username>          Deactivate a user account
  passwd <username>          Change a user's password
  list                       List all users
`);
}

function prompt(question, hidden = false) {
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
      rl.question(question, (ans) => { rl.close(); resolve(ans); });
    }
  });
}

main().catch(err => {
  console.error('Error:', err.message);
  process.exit(1);
});
