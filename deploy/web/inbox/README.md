# Buzón: files members send for a service

`inbox.py` is the mailbox behind https://vea.valdezapps.com/enviar/. It runs in
the `vea-buzon` container from `../docker-compose.yml` (stock
`python:3.12-alpine`, nothing to build) and nginx forwards `/enviar/api/` to it.

## Set up on the server (once)

In the `vea-web` folder on the Pi, after copying `docker-compose.yml`,
`nginx.conf`, `inbox/` and `site/enviar/` from this repo:

```sh
mkdir -p buzon-data            # the container writes here as uid 1000
docker compose up -d --force-recreate
docker exec vea-buzon python /app/inbox.py nuevo "Iglesia Central"
```

The last command prints the link for members and the key for Vea. Share the
link (it carries the church's code). Paste the key in Vea under
Ajustes › Copias y sincronización › Archivos de los miembros.

## Limits (environment variables on the `buzon` service)

| Variable | Default | |
|---|---|---|
| `BUZON_MAX_FILE_MB` | 1024 | one file |
| `BUZON_MAX_MAILBOX_MB` | 8192 | everything waiting for one church |
| `BUZON_MIN_FREE_MB` | 2048 | disk always left free |
| `BUZON_UPLOADS_PER_DAY` | 40 | files per visitor per day |

Also: 10 wrong codes per visitor per hour, only PowerPoint/PDF/video/image
files whose first bytes match their type, half-sent files removed after 6 hours,
and files Vea never fetched removed 14 days after their date. Nothing in the
mailbox is ever served to a browser; only Vea's key can download.

Test: `xvfb-run node .devtools/inbox-smoke.mjs <shots> <work>` (needs python3).
