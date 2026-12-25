#!/usr/bin/env node
/**
 * LAN IP helper for self-hosting (`TASK-030`).
 *
 * Prints every non-internal IPv4 address with the XAMPP client URL, Node room
 * server WebSocket URL, health URL, and the optional single-port `?ws=` link.
 * Usage: npm run lan:ip   (env: ROOM_PORT, WEB_PORT, XAMPP_SUBPATH)
 */
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export function getLanIpv4Addresses(interfaces = os.networkInterfaces()) {
  const addresses = [];
  for (const [name, entries] of Object.entries(interfaces)) {
    for (const entry of entries ?? []) {
      if (entry.family === 'IPv4' && !entry.internal && !entry.address.startsWith('169.254.')) {
        addresses.push({ name, address: entry.address });
      }
    }
  }
  return addresses;
}

export function buildHostingUrls(address, options = {}) {
  const roomPort = Number(options.roomPort || 8787);
  const webPort = Number(options.webPort || 80);
  const subpath = String(options.subpath || 'ultimate-pingpong').replace(/^\/+|\/+$/g, '');
  const webAuthority = webPort === 80 ? address : `${address}:${webPort}`;
  const pageUrl = `http://${webAuthority}/${subpath}/`;
  return {
    pageUrl,
    pageUrlWithWsOverride: `${pageUrl}?ws=${encodeURIComponent(`ws://${address}:${roomPort}/ws`)}`,
    proxyPageUrlWithWsOverride: `${pageUrl}?ws=${encodeURIComponent(`ws://${address}/ws`)}`,
    wsUrl: `ws://${address}:${roomPort}/ws`,
    healthUrl: `http://${address}:${roomPort}/health`,
  };
}

function main() {
  const roomPort = process.env.ROOM_PORT || '8787';
  const webPort = process.env.WEB_PORT || '80';
  const subpath = process.env.XAMPP_SUBPATH || 'ultimate-pingpong';
  const addresses = getLanIpv4Addresses();
  console.log('Ultimate Pingpong — self-hosted LAN URLs');
  console.log('=========================================');
  if (addresses.length === 0) {
    console.log('No non-internal IPv4 LAN address found; use localhost for same-PC play.');
    const local = buildHostingUrls('127.0.0.1', { roomPort, webPort, subpath });
    console.log(`  Client:  ${local.pageUrl}`);
    console.log(`  WS:      ${local.wsUrl}`);
    console.log(`  Health:  ${local.healthUrl}`);
    return;
  }
  for (const { name, address } of addresses) {
    const urls = buildHostingUrls(address, { roomPort, webPort, subpath });
    console.log(`\n[${name}] ${address}`);
    console.log(`  Client (XAMPP Apache):       ${urls.pageUrl}`);
    console.log(`  Client + explicit WS override: ${urls.pageUrlWithWsOverride}`);
    console.log(`  Room server WebSocket:       ${urls.wsUrl}`);
    console.log(`  Room server health:          ${urls.healthUrl}`);
    console.log(`  Apache proxy single-port:    ${urls.proxyPageUrlWithWsOverride}`);
  }
  console.log('\nNotes:');
  console.log('- XAMPP Apache serves the copied dist/ folder from htdocs/ultimate-pingpong.');
  console.log('- The client derives ws://<page-host>:8787/ws by default; use ?ws= for a proxy/WSS URL.');
  console.log('- Open TCP ' + roomPort + ' (and ' + webPort + ') on Windows Firewall for Private networks only.');
  console.log('- Do not expose the plain ws:// room server to the internet; terminate TLS with wss://.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main();
}
