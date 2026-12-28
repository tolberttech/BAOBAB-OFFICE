# Deployment

## One server with Docker

You need a Linux server with Docker, ports 80 and 443 open, and a domain whose DNS points at it. Start with 2 GB of memory; this is a cautious guess, not a measurement.

```sh
cp .env.example .env      # fill in DOMAIN, POSTGRES_PASSWORD and SECRET_KEY
docker compose up -d --build
docker compose ps         # app and db should say "healthy"
```

This starts PostgreSQL, Baobab Office and Caddy, which gets and renews the HTTPS certificate. Open `https://your-domain` and create the first account. Then consider `ALLOW_REGISTRATION=false`: the reason is in [Security](SECURITY.md).

HTTPS is required in production: the sign-in cookie, offline use and installation depend on it.

Keep a copy of `SECRET_KEY` away from the server. Without it nobody with two-step sign-in can sign in until an operator resets them. Documents do not depend on it.

## Back up and restore

Everything is in PostgreSQL.

```sh
docker compose exec -T db pg_dump -U baobab -Fc baobab > baobab-$(date +%F).dump
```

Run it every day from cron and copy the file to another place. To restore, which **replaces everything**:

```sh
docker compose stop app
docker compose exec -T db dropdb -U baobab baobab
docker compose exec -T db createdb -U baobab baobab
docker compose exec -T db pg_restore -U baobab -d baobab --exit-on-error < baobab-2026-12-28.dump
docker compose up -d app
```

## Update

Back up, then `git pull && docker compose up -d --build`. Database changes run on start. A migration that has already run and was then edited stops the server instead of guessing. People keep writing during the restart; their changes are sent afterwards.

## Help someone who is locked out

```sh
docker compose exec app node apps/server/src/admin.ts reset-password person@example.org
docker compose exec app node apps/server/src/admin.ts reset-mfa person@example.org
```

Without Docker: `npm run admin -- reset-password person@example.org`. With the embedded database, stop the server first.

## Without Docker

Node 22.18 or newer, PostgreSQL 16, and LibreOffice Writer and Calc for PDF.

```sh
npm ci && npm run build
NODE_ENV=production DATABASE_URL=postgres://… SECRET_KEY=… PUBLIC_URL=https://office.example.org npm start
```

Put a proxy with HTTPS in front that passes WebSockets. Set `TRUST_PROXY=true` only when that proxy sets `X-Forwarded-For` itself; otherwise anyone can pretend to have another address. All settings are explained in `.env.example`.

`GET /api/health` answers 200 when the server and its database work.

## Checking uploads for viruses

Run [ClamAV](https://www.clamav.net) where only this server can reach it, for example with the image `clamav/clamav`, and set `CLAMAV=clamav:3310`. Set `StreamMaxLength` in its settings to at least `STORAGE_LIMIT_MB`: a file it cannot check is held back, not let through. While the scanner is away, uploads wait and are tried again.
