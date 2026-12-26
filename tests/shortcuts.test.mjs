import assert from "node:assert/strict";
import test from "node:test";
import { gameCommand, gameState, readBindings } from "../shortcuts.js";

const defaults = { previous: "KeyA", next: "KeyD", toggle: "Space" };
const bindings = { previous: "ArrowLeft", next: "ArrowRight", toggle: "KeyP" };
const state = (...raw) => gameState({ ffState: () => raw });

test("restores custom keys from storage", () => {
  const storage = new Map([["fastfood-game.shortcuts.v1", JSON.stringify(bindings)]]);
  assert.deepEqual(readBindings({ getItem: key => storage.get(key) }), bindings);
});

test("uses defaults for missing, corrupt, incomplete, duplicate or reserved keys", () => {
  for (const value of [
    null, "{", JSON.stringify({ previous: "KeyW" }),
    JSON.stringify({ ...bindings, toggle: "ArrowLeft" }),
    JSON.stringify({ ...bindings, toggle: "Escape" }),
  ]) {
    assert.deepEqual(readBindings({ getItem: () => value }), defaults);
  }
  assert.deepEqual(readBindings({ getItem() { throw new Error("Storage denied"); } }), defaults);
});

test("scene navigation wraps and follows mouse selections even while paused", () => {
  let scene = "agricoltura";
  const player = { ffState: () => [4, false, null, scene, false] };
  assert.equal(gameCommand(gameState(player), "previous"), "ffScene3");
  scene = "brand";
  assert.equal(gameCommand(gameState(player), "next"), "ffScene0");
  scene = "retail";
  assert.equal(gameCommand(gameState(player), "previous"), "ffScene1");
  assert.equal(gameCommand(gameState(player), "next"), "ffScene3");
});

test("toggle starts only from a ready title and follows the game clock", () => {
  const title = state(2, false, 5);
  assert.equal(gameCommand(title, "toggle"), "ffStart");
  assert.equal(gameCommand(title, "next"), undefined);
  assert.equal(gameCommand(state(4, false, null, "allevamento", true), "toggle"), "ffPause");
  assert.equal(gameCommand(state(4, false, null, "allevamento", false), "toggle"), "ffResume");
});

test("menu position is available but shortcuts stay inactive outside gameplay", () => {
  const menu = state(4, false, null, "retail", true, false, true, 100, 80);
  assert.deepEqual(menu, { screen: "menu", x: 100, y: 80 });
  for (const screen of [
    menu, gameState({}), state(2, false, 4), state(2, true, 5),
    state(4, true, null, "retail", true), state(4, false, null, "retail", true, true),
    state(4, false, null, "unknown", true),
  ]) {
    for (const action of Object.keys(defaults)) assert.equal(gameCommand(screen, action), undefined);
  }
});
