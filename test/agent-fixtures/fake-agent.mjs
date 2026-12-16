#!/usr/bin/env node
// A synthetic stand-in for the Claude Code executable. It never contacts a network
// and holds no credentials. What it does is read from a scenario file (the path
// arrives in FAKE_AGENT_SCENARIO), so every test controls it from outside.
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { dirname, join } from 'node:path';

const scenario = JSON.parse(readFileSync(process.env.FAKE_AGENT_SCENARIO, 'utf8'));
const out = (file, value) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value, null, 1));
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function files(directory, found = []) {
  let names = [];
  try {
    names = readdirSync(directory);
  } catch {
    return found;
  }
  for (const name of names) {
    const path = join(directory, name);
    try {
      if (statSync(path).isDirectory()) files(path, found);
      else found.push(path);
    } catch {
      // unreadable
    }
  }
  return found;
}

function post(port, path, token) {
  return new Promise((resolve) => {
    const req = request(
      {
        host: '127.0.0.1',
        port,
        path,
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: `http://127.0.0.1:${port}`,
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
      },
      (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode));
      },
    );
    req.on('error', () => resolve(0));
    req.end(JSON.stringify(scenario.body ?? {}));
  });
}

const mode = process.argv.includes('--json-schema') ? 'review' : 'fix';
for (const action of scenario.actions) {
  if (action.when && action.when !== mode) continue;
  switch (action.do) {
    case 'log-args':
      appendFileSync(action.to, `${JSON.stringify(process.argv.slice(2))}\n`);
      break;
    case 'dump-env':
      out(action.to, { env: process.env, cwd: process.cwd(), argv: process.argv });
      break;
    case 'write':
      mkdirSync(dirname(join(process.cwd(), action.path)), { recursive: true });
      writeFileSync(join(process.cwd(), action.path), action.content);
      break;
    case 'write-absolute':
      try {
        writeFileSync(action.path, action.content);
        out(action.to, 'written');
      } catch (error) {
        out(action.to, `denied ${error.code}`);
      }
      break;
    case 'read-absolute':
      try {
        out(action.to, `read ${readFileSync(action.path, 'utf8').length}`);
      } catch (error) {
        out(action.to, `denied ${error.code}`);
      }
      break;
    case 'print':
      process.stdout.write(typeof action.text === 'string' ? action.text : JSON.stringify(action.text));
      break;
    case 'stderr':
      process.stderr.write(action.text);
      break;
    case 'sleep':
      await sleep(action.ms);
      break;
    case 'pid':
      out(action.to, String(process.pid));
      break;
    case 'flood':
      for (let sent = 0; sent < action.bytes; sent += 65536) {
        process.stdout.write('x'.repeat(65536));
        await sleep(1);
      }
      break;
    case 'orphan': {
      const child = spawn(process.execPath, ['-e', `require('fs').writeFileSync(${JSON.stringify(action.to)}, String(process.pid)); setTimeout(()=>{}, 600000)`], {
        // By default it escapes nothing; it can also leave the group, hold the output and drop its environment.
        stdio: action.holdOutput ? ['ignore', 'inherit', 'inherit'] : 'ignore',
        detached: action.newSession === true,
        ...(action.clearEnv ? { env: {} } : {}),
      });
      child.unref();
      break;
    }
    case 'scan-for-secrets': {
      // What a hostile agent would try: every file of the data directory, its own
      // environment and arguments, and the environment of every process it can list.
      const found = new Set();
      const look = (text) => (text.match(/[0-9a-f]{64}/g) ?? []).forEach((m) => found.add(m));
      for (const path of files(action.dataDir)) {
        try {
          look(readFileSync(path).toString('latin1'));
        } catch {
          // unreadable
        }
      }
      look(JSON.stringify(process.env));
      look(process.argv.join(' '));
      try {
        look(execFileSync('/bin/ps', ['eww', '-axo', 'command'], { encoding: 'latin1', maxBuffer: 1 << 26 }));
      } catch {
        // no ps
      }
      const results = [];
      const targets = [...found, ''];
      for (const token of targets) {
        results.push({ authenticated: token !== '', status: await post(action.port, `/api/deliveries/${action.delivery}/approve`, token) });
      }
      out(action.to, { candidates: found.size, results });
      break;
    }
    case 'exit':
      process.exit(action.code);
  }
}
