#!/usr/bin/env node
/**
 * Copies the production client build (`dist/`) into XAMPP's htdocs so Apache
 * serves it at `http://<lan-ip>/ultimate-pingpong/` (`TASK-030`).
 *
 * Defaults: C:/xampp/htdocs/ultimate-pingpong
 * Overrides: XAMPP_HOME, XAMPP_SUBPATH, XAMPP_TARGET (exact target directory).
 */
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { buildHostingUrls, getLanIpv4Addresses } from './lan-ip.mjs';

const projectRoot = path.resolve(import.meta.dirname, '..');
const distDir = path.join(projectRoot, 'dist');
const indexPath = path.join(distDir, 'index.html');
if (!existsSync(indexPath)) {
  console.error('dist/index.html was not found. Run `npm run build:all` first.');
  process.exit(1);
}

const subpath = (process.env.XAMPP_SUBPATH || 'ultimate-pingpong').replace(/^\/+|\/+$/g, '');
const xamppHome = process.env.XAMPP_HOME || 'C:/xampp';
const htdocsDir = process.env.XAMPP_HTDOCS || path.join(xamppHome, 'htdocs');
const target = process.env.XAMPP_TARGET
  ? path.resolve(process.env.XAMPP_TARGET)
  : path.join(htdocsDir, subpath);

const resolvedRoot = path.parse(target).root;
if (target === resolvedRoot || target === projectRoot || target === distDir) {
  console.error(`Refusing to deploy into unsafe target: ${target}`);
  process.exit(1);
}

function countFiles(dir) {
  let files = 0;
  let bytes = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const nested = countFiles(full);
      files += nested.files;
      bytes += nested.bytes;
    } else if (entry.isFile()) {
      files += 1;
      bytes += statSync(full).size;
    }
  }
  return { files, bytes };
}

if (existsSync(target)) {
  rmSync(target, { recursive: true, force: true });
}
mkdirSync(target, { recursive: true });
cpSync(distDir, target, { recursive: true });
const stats = countFiles(target);

console.log('Prepared XAMPP static client:');
console.log(`  From: ${distDir}`);
console.log(`  To:   ${target}`);
console.log(`  Files: ${stats.files} (${(stats.bytes / 1024 / 1024).toFixed(2)} MB)`);
if (!existsSync(htdocsDir)) {
  console.log(`  Note: ${htdocsDir} does not exist — install XAMPP or point XAMPP_TARGET at your Apache document root.`);
}

const roomPort = process.env.ROOM_PORT || '8787';
const webPort = process.env.WEB_PORT || '80';
const addresses = getLanIpv4Addresses();
const printable = addresses.length > 0 ? addresses : [{ name: 'localhost', address: '127.0.0.1' }];
console.log('\nOpen in a browser after starting XAMPP Apache and the room server:');
for (const { address } of printable) {
  const urls = buildHostingUrls(address, { roomPort, webPort, subpath });
  console.log(`  ${urls.pageUrl}    (room server: ${urls.wsUrl})`);
}
console.log('\nNext: start Apache in the XAMPP Control Panel, then run `npm run server` (or scripts\\start-room-server.cmd).');
