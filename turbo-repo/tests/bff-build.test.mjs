import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import test from "node:test";

test("the packaged BFF loads its plugins and health route", { timeout: 15000 }, async (t) => {
  const child = spawn(process.execPath, ["dist/server.js"], {
    cwd: new URL("../apps/bff/", import.meta.url),
    env: { ...process.env, NODE_ENV: "production", HOST: "127.0.0.1", PORT: "0" },
    stdio: ["ignore", "pipe", "inherit"],
  });
  t.after(() => child.kill());
  for await (const line of createInterface({ input: child.stdout })) {
    const port = /Server listening at http:\/\/127\.0\.0\.1:(\d+)/.exec(line)?.[1];
    if (!port) continue;

    const response = await fetch(`http://127.0.0.1:${port}/health`, { signal: t.signal });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).status, true);
    const schema = await fetch(`http://127.0.0.1:${port}/swagger/json`, { signal: t.signal });
    assert.equal(schema.status, 200);
    assert.ok((await schema.json()).paths["/health/"].get);
    return;
  }
  assert.fail("BFF exited before it started listening");
});
