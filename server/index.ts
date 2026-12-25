import {
  DEFAULT_SERVER_HOST,
  DEFAULT_SERVER_PORT,
  HEALTH_PATH,
  WS_PATH,
} from '../src/net/protocol';
import { startRoomServer } from './wsServer';

function parsePort(raw: string | undefined): number {
  if (!raw) {
    return DEFAULT_SERVER_PORT;
  }
  const value = Number.parseInt(raw, 10);
  if (!Number.isInteger(value) || value < 0 || value > 65535) {
    return DEFAULT_SERVER_PORT;
  }
  return value;
}

const port = parsePort(process.env.PORT);
const host = process.env.HOST || DEFAULT_SERVER_HOST;

const server = await startRoomServer({
  port,
  host,
  log: (message) => console.log(message),
});

console.log(
  `[room-server] LAN clients connect to ws://<this-pc-lan-ip>:${server.port}${WS_PATH}; health check http://<this-pc-lan-ip>:${server.port}${HEALTH_PATH}`,
);

let shuttingDown = false;
const shutdown = async (): Promise<void> => {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  console.log('[room-server] Shutting down…');
  await server.close();
  process.exit(0);
};

process.on('SIGINT', () => {
  void shutdown();
});
process.on('SIGTERM', () => {
  void shutdown();
});
