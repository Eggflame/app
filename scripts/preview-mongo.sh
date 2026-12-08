#!/usr/bin/env bash
set -euo pipefail
common=(--dbpath /data/db --wiredTigerCacheSizeGB 0.25 --setParameter indexBuildMinAvailableDiskSpaceMB=0 --quiet)

wait_for() {
	until mongosh --quiet --port "$1" --eval 'db.adminCommand({ ping: 1 })' >/dev/null 2>&1; do
		kill -0 "$2"
		sleep 0.2
	done
}

if [[ ! -e /data/db/.seeded ]]; then
	mongod --bind_ip 127.0.0.1 --port 27018 "${common[@]}" &
	seed_pid=$!
	wait_for 27018 "$seed_pid"
	mongosh --quiet --port 27018 --eval '
	const target = db.getSiblingDB("preview");
	const seed = EJSON.parse(process.env.PREVIEW_SEED);
	for (const [name, { docs, indexes }] of Object.entries(seed)) {
		target.createCollection(name);
		if (indexes.length > 0) target.runCommand({ createIndexes: name, indexes });
		if (docs.length > 0) target.getCollection(name).insertMany(docs);
	}
	print(`Seeded ${Object.keys(seed).length} collections.`);
	'
	mongosh --quiet --port 27018 --eval 'db.getSiblingDB("admin").shutdownServer()' >/dev/null 2>&1 || true
	wait "$seed_pid" || true
	touch /data/db/.seeded
fi

mongod --replSet rs0 --bind_ip_all --port 27017 "${common[@]}" &
mongod_pid=$!
wait_for 27017 "$mongod_pid"
mongosh --quiet --eval '
try {
	rs.status();
} catch {
	rs.initiate({ _id: "rs0", members: [{ _id: 0, host: "127.0.0.1:27017" }] });
}
while (!db.hello().isWritablePrimary) sleep(100);
print("Primary ready.");
'
wait "$mongod_pid"
