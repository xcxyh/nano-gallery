#!/bin/sh
set -eu
# Secrets are injected at provisioning time through a private SQL file.
psql -v ON_ERROR_STOP=1 --username postgres --dbname gallery -f /docker-entrypoint-initdb.d/roles.private
