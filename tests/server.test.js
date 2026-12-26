import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../server.js";

const audioDir = mkdtempSync(join(tmpdir(), "ost-audio-"));
const bytes = Buffer.from("0123456789abcdefghijklmnopqrstuvwxyz");
writeFileSync(join(audioDir, "test.mp3"), bytes);

const app = createApp({ audioDir });
const server = app.listen(0, "127.0.0.1");
await new Promise((resolve) => server.once("listening", resolve));
const base = `http://127.0.0.1:${server.address().port}`;

after(() => {
  server.close();
  rmSync(audioDir, { recursive: true, force: true });
});

test("serves index with security headers", async () => {
  const res = await fetch(`${base}/`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type") || "", /text\/html/);
  assert.ok(res.headers.get("content-security-policy"));
  assert.equal(res.headers.get("x-content-type-options"), "nosniff");
  assert.equal(res.headers.get("x-frame-options"), "DENY");
  assert.equal(res.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
  assert.equal(res.headers.get("x-powered-by"), null);
});

test("returns 404 for disallowed and missing files", async () => {
  for (const p of ["/server.js", "/package.json", "/node_modules/express/package.json", "/css/missing.css", "/audio/missing.mp3", "/.env"]) {
    const res = await fetch(`${base}${p}`);
    assert.equal(res.status, 404, p);
  }
});

test("serves static assets", async () => {
  for (const p of ["/css/styles.css", "/js/app.js"]) {
    const res = await fetch(`${base}${p}`);
    assert.equal(res.status, 200, p);
  }
});

test("serves local audio with HTTP Range support", async () => {
  const res = await fetch(`${base}/audio/test.mp3`, { headers: { Range: "bytes=0-3" } });
  assert.equal(res.status, 206);
  assert.equal(res.headers.get("accept-ranges"), "bytes");
  const body = Buffer.from(await res.arrayBuffer());
  assert.deepEqual(body, bytes.subarray(0, 4));
});
