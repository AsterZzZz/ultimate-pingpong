import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { WebSocket, WebSocketServer } from 'ws';
import {
  DEFAULT_SERVER_HOST,
  DEFAULT_SERVER_PORT,
  HEALTH_PATH,
  PROTOCOL_VERSION,
  WS_PATH,
  encodeServerMessage,
} from '../src/net/protocol';
import type { ServerMessage } from '../src/net/protocol';
import { RoomManager } from './roomManager';
import type { RoomManagerOptions, TransportConnection } from './roomManager';

export interface RoomServerOptions {
  port?: number;
  host?: string;
  manager?: RoomManager;
  managerOptions?: RoomManagerOptions;
  /** Simulation loop cadence; set 0 to disable (tests step `manager.tick`). */
  simulationIntervalMs?: number;
  housekeepingIntervalMs?: number;
  heartbeatIntervalMs?: number;
  log?: (message: string) => void;
}

export interface RoomServerHandle {
  manager: RoomManager;
  port: number;
  host: string;
  httpServer: Server;
  wss: WebSocketServer;
  close(): Promise<void>;
}

interface LiveClient {
  transport: TransportConnection;
  alive: boolean;
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
    'cache-control': 'no-store',
    'access-control-allow-origin': '*',
  });
  response.end(payload);
}

/**
 * Node HTTP + WebSocket adapter for the authoritative room server (`TASK-028`).
 *
 * - `GET /health` → JSON status (`ok`, protocol version, rooms, connections…)
 * - `WS /ws` → versioned JSON protocol handled by `RoomManager`
 * - Heartbeat pings + app-level ping/pong; dead sockets are terminated.
 * - Fixed simulation loop (default 8 ms) drives `RoomManager.tick()`.
 */
export function startRoomServer(options: RoomServerOptions = {}): Promise<RoomServerHandle> {
  const host = options.host ?? DEFAULT_SERVER_HOST;
  const requestedPort = options.port ?? DEFAULT_SERVER_PORT;
  const heartbeatIntervalMs =
    options.heartbeatIntervalMs ??
    options.managerOptions?.heartbeatIntervalMs ??
    15_000;
  const manager =
    options.manager ??
    new RoomManager({
      ...options.managerOptions,
      heartbeatIntervalMs,
    });
  const simulationIntervalMs = options.simulationIntervalMs ?? 8;
  const housekeepingIntervalMs = options.housekeepingIntervalMs ?? 1_000;
  const startedAt = Date.now();

  const httpServer = createServer((request: IncomingMessage, response: ServerResponse) => {
    if (request.method === 'OPTIONS') {
      response.writeHead(204, {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET, OPTIONS',
        'access-control-allow-headers': 'content-type',
      });
      response.end();
      return;
    }
    const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);
    if (request.method === 'GET' && url.pathname === HEALTH_PATH) {
      sendJson(response, 200, {
        ok: true,
        service: 'ultimate-pingpong-room-server',
        protocolVersion: PROTOCOL_VERSION,
        rooms: manager.roomCount,
        connections: manager.connectionCount,
        snapshotHz: manager.snapshotHz,
        uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
      });
      return;
    }
    sendJson(response, 404, { ok: false, error: 'not_found' });
  });

  const wss = new WebSocketServer({ server: httpServer, path: WS_PATH });
  const liveClients = new Map<WebSocket, LiveClient>();

  wss.on('connection', (socket: WebSocket) => {
    const id = `c_${randomUUID()}`;
    const transport: TransportConnection = {
      id,
      send(message: ServerMessage): void {
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(encodeServerMessage(message));
        }
      },
      close(code?: number, reason?: string): void {
        try {
          socket.close(code, reason);
        } catch {
          // Socket already closing.
        }
      },
    };
    const live: LiveClient = { transport, alive: true };
    liveClients.set(socket, live);
    manager.connect(transport);

    socket.on('message', (data) => {
      live.alive = true;
      const text =
        typeof data === 'string'
          ? data
          : Array.isArray(data)
            ? Buffer.concat(data).toString('utf8')
            : Buffer.isBuffer(data)
              ? data.toString('utf8')
              : Buffer.from(data as ArrayBuffer).toString('utf8');
      manager.receive(transport, text);
    });
    socket.on('pong', () => {
      live.alive = true;
      manager.heartbeat(transport);
    });
    socket.on('close', () => {
      liveClients.delete(socket);
      manager.disconnect(transport);
    });
    socket.on('error', () => {
      // The close handler cleans up; avoid crashing the process.
    });
  });

  const timers: ReturnType<typeof setInterval>[] = [];

  if (simulationIntervalMs > 0) {
    timers.push(setInterval(() => manager.tick(), simulationIntervalMs));
  }
  if (housekeepingIntervalMs > 0) {
    timers.push(setInterval(() => manager.housekeeping(), housekeepingIntervalMs));
  }
  const heartbeatTimer = setInterval(() => {
    for (const [socket, live] of liveClients) {
      if (!live.alive) {
        socket.terminate();
        continue;
      }
      live.alive = false;
      try {
        socket.ping();
      } catch {
        socket.terminate();
      }
    }
  }, Math.max(100, heartbeatIntervalMs));
  timers.push(heartbeatTimer);

  return new Promise<RoomServerHandle>((resolve, reject) => {
    const onError = (error: Error): void => {
      for (const timer of timers) {
        clearInterval(timer);
      }
      reject(error);
    };
    httpServer.once('error', onError);
    httpServer.listen(requestedPort, host, () => {
      httpServer.off('error', onError);
      const address = httpServer.address() as AddressInfo | null;
      const actualPort = address?.port ?? requestedPort;
      const log = options.log ?? (() => undefined);
      log(
        `[room-server] Ultimate Pingpong room server listening on http://${host}:${actualPort}`,
      );
      log(`[room-server] WebSocket path ${WS_PATH} · health ${HEALTH_PATH} · protocol v${PROTOCOL_VERSION}`);

      resolve({
        manager,
        port: actualPort,
        host,
        httpServer,
        wss,
        async close(): Promise<void> {
          for (const timer of timers) {
            clearInterval(timer);
          }
          for (const socket of wss.clients) {
            try {
              socket.terminate();
            } catch {
              // already closed
            }
          }
          await new Promise<void>((done) => {
            wss.close(() => done());
          });
          await new Promise<void>((done) => {
            httpServer.close(() => done());
            httpServer.closeAllConnections?.();
          });
        },
      });
    });
  });
}
