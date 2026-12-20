#!/bin/sh
set -eu
dir=$(mktemp -d)
port=$(node -e "const s=require('net').createServer();s.listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})")
mongod --dbpath "$dir" --bind_ip 127.0.0.1 --port "$port" --logpath "$dir/mongo.log" --wiredTigerCacheSizeGB 0.25 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; wait "$pid" || true; node -e "require(\"fs\").rmSync(process.argv[1],{recursive:true,force:true})" "$dir"' EXIT
TEST_MONGODB_URI="mongodb://127.0.0.1:$port" npm run check
