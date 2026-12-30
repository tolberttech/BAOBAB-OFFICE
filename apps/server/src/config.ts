import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { HOSTS, type PushOptions } from './notices.ts';

export interface Config {
  /** Whose addresses for notices to closed browsers are accepted, and how often to look for reminders. */
  push: PushOptions;
  production: boolean; host: string; port: number; dataDir: string; databaseUrl: string | null;
  /** The address people type, when a proxy changes the Host header. */
  publicUrl: string | null;
  secretKey: Buffer; allowRegistration: boolean; /** New accounts from one internet address in an hour. */ signUps?: number; trustProxy: boolean; storageLimit: number; soffice: string | null; /** Where the program answers that opens files of older programs: see opener.ts. */ opener: string | null; /** Host and port of a ClamAV scanner for uploaded files. */ scanner: string | null; logLevel: string; /** Whether people may follow calendars at addresses of the network this server stands in. */ ownNetwork: boolean;
  /** Helpers for calls between people behind home routers: addresses that begin with stun: or turn:, the secret shared with the relay, and whether everything goes through it, so that people in a call do not see each other's internet address. */
  relay: { servers: string[]; secret: string | null; only: boolean; /** How long a place in a call is kept for someone whose connection broke, in milliseconds. */ grace?: number };
}

const flag = (v: string | undefined, fallback: boolean) => (v === undefined || v === '' ? fallback : /^(1|true|yes|on)$/i.test(v));

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const production = env.NODE_ENV === 'production';
  const dataDir = resolve(env.DATA_DIR || 'data');
  return {
    production, dataDir, host: env.HOST || (production ? '0.0.0.0' : '127.0.0.1'), port: Number(env.PORT) || 4100,
    databaseUrl: env.DATABASE_URL || null, publicUrl: env.PUBLIC_URL ? new URL(env.PUBLIC_URL).origin : null,
    secretKey: secretKey(env.SECRET_KEY, production, dataDir),
    allowRegistration: flag(env.ALLOW_REGISTRATION, true), signUps: Number(env.SIGN_UPS_PER_HOUR) || 300, trustProxy: flag(env.TRUST_PROXY, false),
    storageLimit: (Number(env.STORAGE_LIMIT_MB) || 1024) * 1024 * 1024,
    soffice: env.SOFFICE_PATH || ['/usr/bin/soffice', '/Applications/LibreOffice.app/Contents/MacOS/soffice', 'C:\\Program Files\\LibreOffice\\program\\soffice.exe'].find((p) => existsSync(p)) || null,
    opener: env.OPENER ? new URL(env.OPENER).origin : null, scanner: env.CLAMAV || null, ownNetwork: flag(env.CALENDARS_FROM_OWN_NETWORK, false),
    relay: { servers: (env.ICE_SERVERS || '').split(/[\s,]+/).filter((s) => /^(stuns?|turns?):[^\s/@]+$/.test(s)).slice(0, 8), secret: env.TURN_SECRET || null, only: flag(env.TURN_ONLY, false) },
    push: { hosts: [...HOSTS, ...(env.PUSH_HOSTS || '').split(/[\s,]+/).filter(Boolean)] },
    logLevel: env.LOG_LEVEL || 'info',
  };
}

/** Encrypts two-step sign-in secrets. In production it must be set, so that losing a disk does not lose it, and stealing a database does not reveal it. */
function secretKey(value: string | undefined, production: boolean, dataDir: string): Buffer {
  if (value) {
    const key = Buffer.from(value, 'hex');
    if (key.length !== 32) throw new Error('SECRET_KEY must be 64 hexadecimal characters. Make one with: openssl rand -hex 32');
    return key;
  }
  if (production) throw new Error('Set SECRET_KEY before running in production. Make one with: openssl rand -hex 32');
  mkdirSync(dataDir, { recursive: true });
  const file = join(dataDir, 'secret.key');
  if (!existsSync(file)) writeFileSync(file, randomBytes(32).toString('hex'), { mode: 0o600 });
  return Buffer.from(readFileSync(file, 'utf8').trim(), 'hex');
}
