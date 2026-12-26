import { addGameControls } from "./game-bridge.js";
import { attachShortcuts } from "./shortcuts.js";

(() => {
  const SWF_URL = `McDonalds_fixed.swf?v=${Date.now()}`;

  const container = document.getElementById("ruffle-container");
  const playerFrame = document.getElementById("player-frame");
  const loadingOverlay = document.getElementById("loading-overlay");
  const statusText = document.getElementById("status-text");

  const btnMute = document.getElementById("btn-mute");
  const btnRestart = document.getElementById("btn-restart");
  const btnGuide = document.getElementById("btn-guide");
  const btnCloseGuide = document.getElementById("btn-close-guide");
  const btnFullscreen = document.getElementById("btn-fullscreen");
  const guidePanel = document.getElementById("guide-panel");

  let player = null;
  let detachShortcuts;
  let isMuted = true;

  function setStatus(message) {
    statusText.textContent = `狀態：${message}`;
  }

  function updateMuteButton() {
    const iconEl = btnMute.querySelector(".icon");
    const labelEl = btnMute.querySelector(".label");
    iconEl.textContent = isMuted ? "🔇" : "🔊";
    labelEl.textContent = isMuted ? "音效：關" : "音效：開";
    btnMute.setAttribute("aria-pressed", String(isMuted));
  }

  // The SWF requests this family for both text fields and ActionScript text.
  // Load the local font before Ruffle caches its first Canvas measurement.
  async function loadGameFont() {
    try {
      if (typeof OffscreenCanvas !== "undefined" &&
          new OffscreenCanvas(1, 1).getContext("2d") && document.fonts) {
        const face = new FontFace("Fastfood UI Taiwan", 'local("MingLiU"), local("細明體")');
        document.fonts.add(await face.load());
        return "canvas";
      }
    } catch {
      // Local fonts may be unavailable or blocked by browser privacy settings.
    }
    return "embedded";
  }

  const gameFont = loadGameFont();

  async function mountGame() {
    if (!window.RufflePlayer) {
      setStatus("無法載入 Ruffle，請確認 ruffle/ruffle.js 檔案是否存在。");
      return;
    }

    loadingOverlay.classList.remove("is-hidden");
    setStatus("正在載入遊戲…");

    const deviceFontRenderer = await gameFont;
    window.RufflePlayer.config = {
      publicPath: "./ruffle/",
      autoplay: "on",
      unmuteOverlay: "hidden",
      letterbox: "on",
      scale: "showAll",
      quality: "high",
      backgroundColor: "#141210",
      splashScreen: false,
      contextMenu: "on",
      allowScriptAccess: true,
      deviceFontRenderer,
      fontSources: deviceFontRenderer === "embedded" ? ["./fonts/cjk.ttf"] : [],
      defaultFonts: {
        sans: ["Fastfood UI Taiwan"],
        serif: ["Fastfood UI Taiwan"],
        typewriter: ["Fastfood UI Taiwan"],
      },
    };

    const ruffle = window.RufflePlayer.newest();
    detachShortcuts?.();
    detachShortcuts = null;
    container.innerHTML = "";
    player = ruffle.createPlayer();
    player.style.width = "100%";
    player.style.height = "100%";
    container.appendChild(player);

    try {
      const response = await fetch(SWF_URL);
      if (!response.ok) throw new Error(`SWF HTTP ${response.status}`);
      let data = new Uint8Array(await response.arrayBuffer());
      try {
        data = await addGameControls(data);
        detachShortcuts = attachShortcuts(player);
      } catch (err) {
        // Keep the original mouse controls on unsupported browsers or movies.
        console.warn("無法啟用快捷鍵，仍可使用滑鼠遊玩。", err);
      }
      await player.load({ data, swfFileName: "McDonalds_fixed.swf" });
      player.volume = isMuted ? 0 : 1;
      loadingOverlay.classList.add("is-hidden");
      setStatus("遊戲執行中");
    } catch (err) {
      detachShortcuts?.();
      detachShortcuts = null;
      console.error("Failed to load SWF:", err);
      setStatus("遊戲載入失敗，請確認開啟網頁的方式。");
      loadingOverlay.querySelector("p").textContent =
        "無法載入遊戲。請透過網站或本機 HTTP 伺服器開啟這個網頁。";
    }
  }

  btnMute.addEventListener("click", () => {
    isMuted = !isMuted;
    if (player) {
      player.volume = isMuted ? 0 : 1;
    }
    updateMuteButton();
  });

  btnRestart.addEventListener("click", () => {
    mountGame();
  });

  btnFullscreen.addEventListener("click", async () => {
    try {
      if (!document.fullscreenElement) {
        await playerFrame.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch (err) {
      console.warn("Fullscreen request failed:", err);
    }
  });

  document.addEventListener("fullscreenchange", () => {
    const labelEl = btnFullscreen.querySelector(".label");
    labelEl.textContent = document.fullscreenElement ? "離開全螢幕" : "全螢幕";
  });

  function toggleGuide(forceState) {
    const nextOpen =
      typeof forceState === "boolean" ? forceState : guidePanel.hidden;
    guidePanel.hidden = !nextOpen;
    btnGuide.setAttribute("aria-expanded", String(nextOpen));
  }

  btnGuide.addEventListener("click", () => toggleGuide());
  btnCloseGuide.addEventListener("click", () => toggleGuide(false));

  window.addEventListener("DOMContentLoaded", () => {
    updateMuteButton();
    mountGame();
  });
})();
