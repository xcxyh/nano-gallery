#!/usr/bin/env bash
set -euo pipefail
umask 077
cd /opt/nano-gallery/backend
mkdir -p backups/database backups/storage
chmod 700 backups backups/database backups/storage
stamp="$(date +%Y%m%dT%H%M%S)"
dump="backups/database/gallery-${stamp}.dump"
docker compose exec -T db pg_dump -U postgres -d gallery -Fc > "${dump}.partial"
test -s "${dump}.partial"
mv "${dump}.partial" "$dump"
# Preserve prior image versions; do not propagate deletions from the live store.
rsync -a --ignore-existing data/storage/ backups/storage/
sha256sum "$dump" > "${dump}.sha256"
echo "Backup completed: ${stamp}"
