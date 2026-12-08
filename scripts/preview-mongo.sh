#!/usr/bin/env bash
# Runs inside the MongoDB sidecar of a PR preview. The database lives in memory, so every cold start seeds it again from PREVIEW_SEED.
set -euo pipefail
mongod --replSet rs0 --bind_ip 127.0.0.1 --port 27017 --dbpath /data/db --wiredTigerCacheSizeGB 0.25 --quiet &
mongod_pid=$!
until mongosh --quiet --eval 'db.adminCommand({ ping: 1 })' >/dev/null 2>&1; do
	kill -0 "$mongod_pid"
	sleep 0.2
done
mongosh --quiet --eval '
if (db.adminCommand({ replSetGetStatus: 1 }).ok !== 1) {
	rs.initiate({ _id: "rs0", members: [{ _id: 0, host: "127.0.0.1:27017" }] });
}
while (!db.hello().isWritablePrimary) sleep(100);
const target = db.getSiblingDB("preview");
if (target.getCollectionNames().length === 0) {
	const seed = EJSON.parse(process.env.PREVIEW_SEED);
	for (const [name, { docs, indexes }] of Object.entries(seed)) {
		target.createCollection(name);
		if (indexes.length > 0) target.runCommand({ createIndexes: name, indexes });
		if (docs.length > 0) target.getCollection(name).insertMany(docs);
	}
	print(`Seeded ${Object.keys(seed).length} collections.`);
}
'
wait "$mongod_pid"
