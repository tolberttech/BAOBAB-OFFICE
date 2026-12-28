/** Help for people locked out, run by whoever operates the server. Stop the server first when using the embedded database. */
import { existsSync } from 'node:fs';
import { Accounts, record } from './accounts.ts';
import { loadConfig } from './config.ts';
import { openDb } from './db.ts';
import { Limiter } from './limits.ts';
import { newRecoveryCode } from './secrets.ts';

if (existsSync('.env')) process.loadEnvFile('.env');
const [command, email] = process.argv.slice(2);
if (!email || !['reset-password', 'reset-mfa'].includes(command ?? '')) {
  console.log('Usage:\n  npm run admin -- reset-password person@example.org   sets a new random password and signs them out everywhere\n  npm run admin -- reset-mfa person@example.org        turns two-step sign-in off');
  process.exit(1);
}
const config = loadConfig(), db = await openDb(config.databaseUrl, config.dataDir), limiter = new Limiter();
const accounts = new Accounts(db, config.secretKey, limiter), user = await accounts.find(email);
if (!user) console.log('There is no account with that email.');
else if (command === 'reset-password') {
  const password = newRecoveryCode();
  await accounts.setPassword(user.id, password);
  await record(db, 'password_reset_by_operator', { user: user.id });
  console.log(`New password for ${user.email}: ${password}\nAsk them to change it after signing in.`);
} else { await accounts.clearMfa(user.id); await record(db, 'mfa_reset_by_operator', { user: user.id }); console.log(`Two-step sign-in is off for ${user.email}.`); }
limiter.close();
await db.close();
