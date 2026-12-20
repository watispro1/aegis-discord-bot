#!/bin/sh
# A volume mounted at /data (Docker or the host's persistent disk) may be owned by
# root. Give the unprivileged `node` user its data directory, then drop root
# before starting the bot.
set -e
if [ "$(id -u)" = "0" ]; then
  mkdir -p "${AEGIS_DB_PATH:-/data/aegis-db}"
  # Only what is not already node's: a recursive chown of every snapshot and
  # WAL backup on every boot slowed restarts as the volume grew.
  find /data ! -user node -exec chown node:node {} +
  exec su-exec node "$@"
fi
exec "$@"
