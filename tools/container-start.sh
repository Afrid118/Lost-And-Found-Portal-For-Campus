#!/bin/sh
set -eu
# The MySQL service is healthchecked by Docker Compose before startup.
echo "Applying local database schema..."
node tools/migrate.js
if [ "${SEED_LOCAL_DEMO:-NO}" = "YES" ] && [ "${NODE_ENV:-development}" != "production" ]; then
  echo "Creating fictional demo accounts if the database is empty..."
  node tools/seed-if-empty.js
fi
echo "Opening Vel Tech Lost & Found at http://localhost:3000"
exec node server.js
