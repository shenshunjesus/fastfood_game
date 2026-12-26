import assert from "node:assert/strict";
import test from "node:test";
import { deflateSync } from "node:zlib";
import { addGameControls } from "../game-bridge.js";
import { body, movie, tags } from "./swf.mjs";

test("adds a single controls action before the title frame without changing the movie", async () => {
  const input = new Uint8Array(movie);
  const output = Buffer.from(await addGameControls(input));
  assert.ok(movie.equals(input));
  assert.equal(output.toString("ascii", 0, 3), "FWS");
  assert.equal(output[3], movie[3]);
  assert.equal(output.readUInt32LE(4), output.length);

  const patched = output.subarray(8);
  const original = tags(body);
  const updated = tags(patched);
  const title = original.filter(tag => tag.type === 1)[1];
  const action = updated[original.indexOf(title)];
  assert.equal(updated.length, original.length + 1);
  assert.equal(action.type, 12);
  assert.ok(patched.subarray(0, action.start).equals(body.subarray(0, title.start)));
  assert.ok(patched.subarray(action.end).equals(body.subarray(title.start)));

  const code = patched.subarray(action.payload, action.end);
  assert.equal(code.at(-1), 0);
  for (const name of ["ffState", "ffStart", "ffPause", "ffResume", "ffScene0", "ffScene1", "ffScene2", "ffScene3"]) {
    assert.ok(code.includes(name + "\0"), `Missing callback ${name}`);
  }
});

test("rejects an incompatible game missing its agriculture button", async () => {
  const changed = Buffer.from(body);
  const button = tags(changed).find(tag => tag.type === 34 && changed.readUInt16LE(tag.payload) === 426);
  changed.writeUInt16LE(65000, button.payload);
  const input = Buffer.concat([movie.subarray(0, 8), deflateSync(changed)]);
  await assert.rejects(addGameControls(new Uint8Array(input)));
});
