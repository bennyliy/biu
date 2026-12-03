import type { IpcMainEvent, IpcMainInvokeEvent, Rectangle } from "electron";

import { BrowserWindow, ipcMain, screen } from "electron";
import isDev from "electron-is-dev";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { channel } from "./ipc/channel";
import { desktopLyricsStore } from "./store";
import { isTrustedRenderer } from "./trusted-renderer";

const directory = path.dirname(fileURLToPath(import.meta.url));
const indexPath = path.resolve(directory, "../dist/web/index.html");
let lyricsWindow: BrowserWindow | null = null;
let getMainWindow: () => BrowserWindow | null = () => null;
let moveTimer: NodeJS.Timeout | undefined;
let hoverTimer: NodeJS.Timeout | undefined;
let hovered = false;
let locked = false;
let latestFrame: DesktopLyricsFrame = {
  title: "Biu 桌面歌词",
  text: "暂无播放内容",
  translation: "",
  isPlaying: false,
  loading: false,
};
const listeners = new Set<(state: DesktopLyricsState) => void>();
const colorPattern = /^#[0-9a-f]{6}$/i;

const clamp = (value: unknown, min: number, max: number, fallback: number) =>
  typeof value === "number" && Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;

function syncHover() {
  const win = lyricsWindow;
  if (!win || win.isDestroyed()) return;
  const cursor = screen.getCursorScreenPoint();
  const bounds = win.getBounds();
  // 原生拖动区域不产生 DOM 鼠标事件；屏幕坐标与窗口边界都使用 DIP，兼容多屏缩放。
  const inside =
    !locked &&
    cursor.x >= bounds.x &&
    cursor.x < bounds.x + bounds.width &&
    cursor.y >= bounds.y &&
    cursor.y < bounds.y + bounds.height;
  if (inside === hovered) return;
  hovered = inside;
  win.webContents.send(channel.desktopLyrics.hover, hovered);
}

export function getDesktopLyricsState(): DesktopLyricsState {
  const size = lyricsWindow && !lyricsWindow.isDestroyed() ? lyricsWindow.getBounds() : desktopLyricsStore.get("size");
  const color = desktopLyricsStore.get("color");
  return {
    visible: Boolean(lyricsWindow && !lyricsWindow.isDestroyed()),
    locked,
    fontSize: clamp(desktopLyricsStore.get("fontSize"), 18, 64, 32),
    width: clamp(size?.width, 1, 10000, 880),
    height: clamp(size?.height, 1, 10000, 180),
    opacity: clamp(desktopLyricsStore.get("opacity"), 0, 1, 1),
    color: typeof color === "string" && colorPattern.test(color) ? color.toLowerCase() : "#ffe275",
  };
}

export function onDesktopLyricsState(callback: (state: DesktopLyricsState) => void) {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}

function broadcastState() {
  const state = getDesktopLyricsState();
  const main = getMainWindow();
  if (main && !main.isDestroyed()) main.webContents.send(channel.desktopLyrics.state, state);
  if (lyricsWindow && !lyricsWindow.isDestroyed()) lyricsWindow.webContents.send(channel.desktopLyrics.state, state);
  listeners.forEach(callback => callback(state));
  return state;
}

export function getDesktopLyricsBounds(
  area: Rectangle,
  position?: { x: number; y: number },
  size?: { width: number; height: number },
): Rectangle {
  const width = Math.round(Math.min(clamp(size?.width, 480, area.width, 880), area.width));
  const height = Math.round(Math.min(clamp(size?.height, 160, area.height, 180), area.height));
  const x = Number.isFinite(position?.x) ? position!.x : area.x + (area.width - width) / 2;
  const y = Number.isFinite(position?.y) ? position!.y : area.y + area.height - height - 48;
  return {
    x: Math.round(Math.max(area.x, Math.min(area.x + area.width - width, x))),
    y: Math.round(Math.max(area.y, Math.min(area.y + area.height - height, y))),
    width,
    height,
  };
}

function createDesktopLyricsWindow() {
  if (lyricsWindow && !lyricsWindow.isDestroyed()) return;
  const position = desktopLyricsStore.get("position");
  const area =
    position && Number.isFinite(position.x) && Number.isFinite(position.y)
      ? screen.getDisplayNearestPoint(position).workArea
      : screen.getPrimaryDisplay().workArea;
  const win = new BrowserWindow({
    ...getDesktopLyricsBounds(area, position, desktopLyricsStore.get("size")),
    title: "Biu 桌面歌词",
    frame: false,
    transparent: true,
    backgroundColor: "#00000000",
    hasShadow: false,
    // 透明窗使用页面拖柄通过 setBounds 缩放，避免原生缩放破坏透明效果。
    resizable: false,
    minWidth: Math.min(480, area.width),
    minHeight: Math.min(160, area.height),
    maxWidth: area.width,
    maxHeight: area.height,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: !locked,
    show: false,
    webPreferences: {
      preload: path.join(directory, "desktop-lyrics-preload.cjs"),
      partition: "desktop-lyrics",
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      backgroundThrottling: false,
      devTools: isDev,
    },
  });
  lyricsWindow = win;
  hoverTimer = setInterval(syncHover, 80);
  syncHover();
  // 拖动区域的右键触发的是系统窗口菜单，需要在原生窗口层阻止。
  win.on("system-context-menu", event => event.preventDefault());
  win.webContents.on("context-menu", event => event.preventDefault());
  win.setAlwaysOnTop(true, "screen-saver");
  win.setIgnoreMouseEvents(locked, { forward: true });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("will-navigate", event => event.preventDefault());
  win.webContents.session.setPermissionRequestHandler((_, __, callback) => callback(false));
  win.webContents.session.setPermissionCheckHandler(() => false);
  win.once("ready-to-show", () => {
    if (!win.isDestroyed()) win.showInactive();
  });
  win.webContents.on("did-finish-load", () => {
    if (win.isDestroyed()) return;
    win.webContents.send(channel.desktopLyrics.frame, latestFrame);
    win.webContents.send(channel.desktopLyrics.state, getDesktopLyricsState());
    syncHover();
    win.webContents.send(channel.desktopLyrics.hover, hovered);
  });
  const saveBounds = () => {
    clearTimeout(moveTimer);
    moveTimer = setTimeout(() => {
      if (!win.isDestroyed()) {
        const { x, y, width, height } = win.getBounds();
        desktopLyricsStore.set("position", { x, y });
        desktopLyricsStore.set("size", { width, height });
      }
    }, 200);
  };
  win.on("move", saveBounds);
  win.on("resize", () => {
    saveBounds();
    broadcastState();
  });
  win.on("closed", () => {
    if (lyricsWindow === win) {
      clearInterval(hoverTimer);
      hoverTimer = undefined;
      hovered = false;
      lyricsWindow = null;
      locked = false;
      broadcastState();
    }
  });
  void win.loadFile(indexPath, { hash: "desktop-lyrics" });
}

export function setDesktopLyricsVisible(visible: boolean) {
  if (typeof visible !== "boolean") throw new Error("无效的桌面歌词状态");
  desktopLyricsStore.set("visible", visible);
  if (visible) createDesktopLyricsWindow();
  else destroyDesktopLyrics();
  return broadcastState();
}

export function setDesktopLyricsLocked(value: boolean) {
  if (typeof value !== "boolean") throw new Error("无效的锁定状态");
  locked = value;
  lyricsWindow?.setIgnoreMouseEvents(locked, { forward: true });
  lyricsWindow?.setFocusable(!locked);
  syncHover();
  return broadcastState();
}

export function setDesktopLyricsFontSize(size: number) {
  if (typeof size !== "number" || !Number.isFinite(size)) throw new Error("无效的字号");
  desktopLyricsStore.set("fontSize", Math.round(Math.max(18, Math.min(64, size))));
  return broadcastState();
}

export function setDesktopLyricsSize(width: number, height: number) {
  if (typeof width !== "number" || typeof height !== "number" || !Number.isFinite(width) || !Number.isFinite(height)) {
    throw new Error("无效的窗口大小");
  }
  if (locked) throw new Error("请先解锁桌面歌词");
  const win = lyricsWindow && !lyricsWindow.isDestroyed() ? lyricsWindow : null;
  const position = win?.getBounds() || desktopLyricsStore.get("position");
  const area = position ? screen.getDisplayNearestPoint(position).workArea : screen.getPrimaryDisplay().workArea;
  const bounds = getDesktopLyricsBounds(area, position, { width, height });
  if (win) {
    win.setMaximumSize(area.width, area.height);
    win.setBounds(bounds);
  } else desktopLyricsStore.set("size", { width: bounds.width, height: bounds.height });
  return broadcastState();
}

export function setDesktopLyricsAppearance(appearance: DesktopLyricsAppearance) {
  if (!appearance || typeof appearance !== "object" || Array.isArray(appearance)) throw new Error("无效的歌词样式");
  const patch: DesktopLyricsAppearance = {};
  if (appearance.opacity !== undefined) {
    if (typeof appearance.opacity !== "number" || !Number.isFinite(appearance.opacity)) throw new Error("无效的透明度");
    patch.opacity = Math.max(0, Math.min(1, appearance.opacity));
  }
  if (appearance.color !== undefined) {
    if (typeof appearance.color !== "string" || !colorPattern.test(appearance.color)) throw new Error("无效的歌词颜色");
    patch.color = appearance.color.toLowerCase();
  }
  if (Object.keys(patch).length) desktopLyricsStore.set(patch);
  return broadcastState();
}

export function destroyDesktopLyrics() {
  clearTimeout(moveTimer);
  clearInterval(hoverTimer);
  hoverTimer = undefined;
  hovered = false;
  if (lyricsWindow && !lyricsWindow.isDestroyed()) {
    const { x, y, width, height } = lyricsWindow.getBounds();
    desktopLyricsStore.set("position", { x, y });
    desktopLyricsStore.set("size", { width, height });
    lyricsWindow.destroy();
  }
  lyricsWindow = null;
  locked = false;
}

function isTrustedSender(event: IpcMainEvent | IpcMainInvokeEvent, mainOnly = false) {
  return isTrustedRenderer(event, [getMainWindow(), mainOnly ? null : lyricsWindow]);
}

export function registerDesktopLyricsHandlers(props: { getMainWindow: () => BrowserWindow | null }) {
  getMainWindow = props.getMainWindow;
  const requireTrustedSender = (event: IpcMainInvokeEvent) => {
    if (!isTrustedSender(event)) throw new Error("不允许的桌面歌词请求来源");
  };
  ipcMain.handle(channel.desktopLyrics.getSnapshot, event => {
    requireTrustedSender(event);
    syncHover();
    return { state: getDesktopLyricsState(), frame: latestFrame, hovered };
  });
  ipcMain.handle(channel.desktopLyrics.setVisible, (event, visible: boolean) => {
    requireTrustedSender(event);
    return setDesktopLyricsVisible(visible);
  });
  ipcMain.handle(channel.desktopLyrics.setLocked, (event, value: boolean) => {
    requireTrustedSender(event);
    return setDesktopLyricsLocked(value);
  });
  ipcMain.handle(channel.desktopLyrics.setFontSize, (event, size: number) => {
    requireTrustedSender(event);
    return setDesktopLyricsFontSize(size);
  });
  ipcMain.handle(channel.desktopLyrics.setSize, (event, width: number, height: number) => {
    requireTrustedSender(event);
    return setDesktopLyricsSize(width, height);
  });
  ipcMain.handle(channel.desktopLyrics.setAppearance, (event, appearance: DesktopLyricsAppearance) => {
    requireTrustedSender(event);
    return setDesktopLyricsAppearance(appearance);
  });
  ipcMain.on(channel.desktopLyrics.update, (event, frame: DesktopLyricsFrame) => {
    if (
      !isTrustedSender(event, true) ||
      !frame ||
      typeof frame.title !== "string" ||
      typeof frame.text !== "string" ||
      typeof frame.translation !== "string"
    )
      return;
    latestFrame = {
      trackId: typeof frame.trackId === "string" ? frame.trackId.slice(0, 200) : undefined,
      title: frame.title.slice(0, 500),
      text: frame.text.slice(0, 4096),
      translation: frame.translation.slice(0, 4096),
      isPlaying: frame.isPlaying === true,
      loading: frame.loading === true,
    };
    if (lyricsWindow && !lyricsWindow.isDestroyed())
      lyricsWindow.webContents.send(channel.desktopLyrics.frame, latestFrame);
  });
  if (desktopLyricsStore.get("visible")) createDesktopLyricsWindow();
}
