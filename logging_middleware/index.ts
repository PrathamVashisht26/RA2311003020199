import http from 'http';
import https from 'https';

export type Stack = 'backend' | 'frontend';
export type Level = 'debug' | 'info' | 'warn' | 'error' | 'fatal';
export type Package =
  | 'cache'
  | 'controller'
  | 'cron_job'
  | 'db'
  | 'domain'
  | 'handler'
  | 'repository'
  | 'route'
  | 'service'
  | 'api'
  | 'component'
  | 'hook'
  | 'page'
  | 'state'
  | 'style'
  | 'auth'
  | 'config'
  | 'middleware'
  | 'utils';

interface LogPayload {
  stack: Stack;
  level: Level;
  package: Package;
  message: string;
}

const LOG_API_URL = process.env.LOG_API_URL ?? 'http://localhost:4000';

function dispatch(payload: LogPayload): void {
  const body = JSON.stringify(payload);

  let base: URL;
  try {
    base = new URL(LOG_API_URL);
  } catch {
    return;
  }

  const transport = base.protocol === 'https:' ? https : http;
  const path = base.pathname;

  const req = transport.request(
    {
      hostname: base.hostname,
      port: base.port || (base.protocol === 'https:' ? 443 : 80),
      path,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
        'Authorization': `Bearer ${process.env.API_BEARER_TOKEN || ''}`
      },
    },
    () => {}
  );

  req.on('error', () => {});
  req.write(body);
  req.end();
}

export function Log(
  stack: Stack,
  level: Level,
  pkg: Package,
  message: string
): void {
  dispatch({
    stack,
    level,
    package: pkg,
    message,
  });
}
