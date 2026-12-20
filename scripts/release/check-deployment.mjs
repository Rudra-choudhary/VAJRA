import assert from "node:assert/strict";
const target = new URL(process.argv[2]);
assert.equal(target.protocol, "https:");
async function check(path, status) {
  const res = await fetch(new URL(path, target), {
    redirect: "manual",
    signal: AbortSignal.timeout(90000),
  });
  assert.equal(res.status, status, path);
  console.log(status, path);
  return res;
}
assert.equal((await (await check("/api/health", 200)).json()).status, "ok");
for (const path of ["/api/session", "/api/watchlist", "/api/analyses"])
  await check(path, 401);
for (const [provider, host] of [
  ["github", "github.com"],
  ["google", "accounts.google.com"],
]) {
  const r = await check("/api/auth/" + provider, 302);
  const url = new URL(r.headers.get("location"));
  assert.equal(url.hostname, host);
  assert.equal(
    url.searchParams.get("redirect_uri"),
    target.origin + "/api/auth/" + provider + "/callback",
  );
  assert.match(r.headers.get("set-cookie") || "", /HttpOnly/i);
}
for (const file of [
  "LICENSE.txt",
  "LICENSE-MIT.txt",
  "third-party-notices.txt",
]) {
  assert.match(
    await (await check("/" + file, 200)).text(),
    file === "LICENSE.txt"
      ? /VAJRA licensing/
      : file === "LICENSE-MIT.txt"
        ? /MIT License/
        : /react-dom/,
  );
}
