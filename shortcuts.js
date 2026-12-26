import { scenes } from "./game-bridge.js";

const defaults = { previous: "KeyA", next: "KeyD", toggle: "Space" };
const actions = Object.keys(defaults);
const storageKey = "fastfood-game.shortcuts.v1";
const keyLabels = {
  Space: "空白鍵", ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓",
  Enter: "Enter", Backspace: "Backspace", Delete: "Delete", Insert: "Insert",
  Home: "Home", End: "End", PageUp: "Page Up", PageDown: "Page Down",
  Minus: "-", Equal: "=", Comma: ",", Period: ".", Slash: "/", Backslash: "\\",
  BracketLeft: "[", BracketRight: "]", Semicolon: ";", Quote: "'", Backquote: "`",
  NumpadEnter: "Num Enter", NumpadAdd: "Num +", NumpadSubtract: "Num -",
  NumpadMultiply: "Num ×", NumpadDivide: "Num ÷", NumpadDecimal: "Num .",
};

function keyLabel(code) {
  if (typeof code !== "string") return;
  if (/^(Key[A-Z]|Digit[0-9])$/.test(code)) return code.at(-1);
  if (/^Numpad[0-9]$/.test(code)) return "Num " + code.at(-1);
  if (Object.hasOwn(keyLabels, code)) return keyLabels[code];
}

export function readBindings(storage) {
  try {
    const saved = JSON.parse((storage ?? window.localStorage).getItem(storageKey));
    const keys = actions.map(action => saved?.[action]);
    if (keys.every(keyLabel) && new Set(keys).size === actions.length) return saved;
  } catch {
    // Private browsing or a malformed value must not prevent the game loading.
  }
  return { ...defaults };
}

export function gameState(player) {
  const raw = player.ffState?.();
  if (!Array.isArray(raw)) return {};
  const [frame, tutorial, startFrame, scene, running, gameOver, menu, x, y] = raw;
  if (tutorial) return {};
  if (frame === 2 && startFrame === 5) return { screen: "title" };
  if (frame !== 4 || gameOver || !scenes.includes(scene)) return {};
  if (menu) return { screen: "menu", x, y };
  return { screen: "game", scene: scenes.indexOf(scene), running };
}

export function gameCommand(state, action) {
  if (!actions.includes(action)) return;
  if (state.screen === "title" && action === "toggle") return "ffStart";
  if (state.screen !== "game") return;
  if (action === "toggle") return state.running ? "ffPause" : "ffResume";
  const step = action === "previous" ? -1 : 1;
  return "ffScene" + ((state.scene + step + scenes.length) % scenes.length);
}

export function attachShortcuts(player) {
  const layer = document.getElementById("shortcut-layer");
  const contextMenu = player.shadowRoot?.getElementById("context-menu-overlay");
  const opener = document.getElementById("open-shortcuts");
  const dialog = document.getElementById("shortcuts");
  const message = document.getElementById("shortcut-message");
  const buttons = dialog.querySelectorAll("[data-action]");
  const events = new AbortController();
  const options = { signal: events.signal };
  let bindings = readBindings();
  let draft;
  let listening;
  let resumePlayer = false;

  // Ruffle's fullscreen target is the player itself. A slot keeps the menu
  // inside it, while allowing the page stylesheet to style the button.
  if (player.shadowRoot) {
    const slot = document.createElement("slot");
    slot.name = layer.slot;
    player.shadowRoot.append(slot);
    player.append(layer);
  }

  function syncMenu() {
    if (dialog.open || document.hidden) return;
    const { screen, x, y } = gameState(player);
    const hidden = screen !== "title" && screen !== "menu";
    if (layer.hidden !== hidden) layer.hidden = hidden;
    if (layer.hidden) return;
    if (layer.dataset.screen !== screen) layer.dataset.screen = screen;
    if (screen === "menu") {
      // Track the draggable menu in the original 660 × 410 stage.
      const left = Math.max(0, Math.min(x + 34, 660 - 152));
      const above = y + 234 > 369; // Leave the status bar accessible.
      const top = above ? y - 52 : y + 186;
      layer.classList.toggle("above-menu", above);
      opener.style.left = (left / 660 * 100) + "%";
      opener.style.top = (top / 410 * 100) + "%";
    } else {
      layer.classList.remove("above-menu");
      opener.style.left = opener.style.top = "";
    }
  }

  function render(hint = "按 Esc 取消設定。重複的按鍵會自動對調。") {
    for (const button of buttons) {
      const action = button.dataset.action;
      const active = action === listening;
      button.setAttribute("aria-pressed", String(active));
      button.querySelector("kbd").textContent = active ? "請按鍵…" : keyLabel(draft[action]);
    }
    message.textContent = hint;
  }

  opener.addEventListener("click", () => {
    if (layer.hidden) return;
    draft = { ...bindings };
    listening = null;
    render();
    resumePlayer = player.isPlaying;
    if (resumePlayer) player.pause();
    dialog.showModal();
  }, options);

  for (const button of buttons) {
    button.addEventListener("click", () => {
      listening = button.dataset.action;
      render("請按一個新按鍵，或按 Esc 取消改鍵。");
    }, options);
  }

  dialog.querySelector("#reset-shortcuts").addEventListener("click", () => {
    draft = { ...defaults };
    listening = null;
    render("已還原預設值，按「套用」生效。");
  }, options);
  dialog.querySelector("#cancel-shortcuts").addEventListener("click", () => dialog.close(), options);
  dialog.querySelector("#save-shortcuts").addEventListener("click", () => {
    bindings = draft;
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(bindings));
    } catch {
      console.warn("無法儲存快捷鍵，本次遊戲仍可使用。");
    }
    dialog.close();
  }, options);
  dialog.addEventListener("close", () => {
    listening = null;
    if (resumePlayer) player.play();
    // Focus a non-button inside the fullscreen target. Otherwise Space can
    // activate the settings button again instead of starting the game.
    layer.focus({ preventScroll: true });
    syncMenu();
  }, options);

  function handleKey(event) {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229 ||
        event.altKey || event.ctrlKey || event.metaKey) return;
    const code = event.code;
    if (event.shiftKey && code !== "Tab") return;
    if (dialog.open) {
      if (!listening) return;
      if (code === "Tab") {
        listening = null;
        render();
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.repeat) return;
      if (code === "Escape") {
        listening = null;
        render();
        return;
      }
      if (!keyLabel(code)) {
        render("這個按鍵無法使用，請改按其他鍵。");
        return;
      }
      const other = actions.find(action => action !== listening && draft[action] === code);
      if (other) draft[other] = draft[listening];
      draft[listening] = code;
      listening = null;
      render(other ? "已對調兩個動作的快捷鍵，按「套用」生效。" : "按「套用」儲存變更。");
      return;
    }
    const target = event.composedPath()[0];
    if (target === opener) {
      event.stopPropagation();
      return;
    }
    if (target.isContentEditable || target.closest?.("input, textarea, select, button, a, [role=menu]")) return;
    if (contextMenu && !contextMenu.classList.contains("hidden")) return;
    const action = actions.find(name => bindings[name] === code);
    if (!action || !player.isPlaying) return;
    const command = gameCommand(gameState(player), action);
    if (!command || typeof player[command] !== "function") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!event.repeat) player[command]();
  }

  window.addEventListener("keydown", handleKey, { ...options, capture: true });
  const timer = setInterval(syncMenu, 100);
  return () => {
    clearInterval(timer);
    events.abort();
    dialog.close();
    layer.hidden = true;
    document.getElementById("player-frame").append(layer);
  };
}
