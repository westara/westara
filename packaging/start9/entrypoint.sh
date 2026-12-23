#!/bin/sh
# Container start: bring the database up to date, then run the app.
#
# A stack that migrates in a job of its own runs the two commands separately,
# so that only one place migrates.
set -eu

node scripts/prepare-self-host-db.mjs
exec node apps/westara/server.js
