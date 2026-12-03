import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import {
  destroyDesktopLyrics,
  getDesktopLyricsBounds,
  getDesktopLyricsState,
  registerDesktopLyricsHandlers,
  setDesktopLyricsFontSize,
  setDesktopLyricsAppearance,
  setDesktopLyricsSize,
  setDesktopLyricsLocked,
  setDesktopLyricsVisible,
} from "../electron/desktop-lyrics";
import { channel } from "../electron/ipc/channel";

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (...args: any[]) => any>(),
  events: new Map<string, (...args: any[]) => any>(),
  windows: [] as any[],
  prefs: new Map<string, any>(),
  cursor: { x: 0, y: 0 },
}));
vi.mock("electron-is-dev", () => ({ default: false }));
vi.mock("../electron/store", () => ({
  desktopLyricsStore: {
    get: (key: string) => mocks.prefs.get(key),
    set: (key: string | Record<string, unknown>, value?: unknown) => {
      if (typeof key === "string") mocks.prefs.set(key, value);
      else Object.entries(key).forEach(([name, setting]) => mocks.prefs.set(name, setting));
    },
  },
}));
vi.mock("electron", () => {
  class FakeWindow {
    destroyed = false;
    listeners = new Map<string, (...args: any[]) => void>();
    webContents = {
      send: vi.fn(),
      setWindowOpenHandler: vi.fn(),
      on: vi.fn(),
      mainFrame: { url: "" },
      session: { setPermissionRequestHandler: vi.fn(), setPermissionCheckHandler: vi.fn() },
    };
    setAlwaysOnTop = vi.fn();
    setIgnoreMouseEvents = vi.fn();
    setFocusable = vi.fn();
    setResizable = vi.fn();
    setMaximumSize = vi.fn();
    setBounds = vi.fn((bounds: any) => {
      Object.assign(this.options, bounds);
      this.listeners.get("resize")?.();
    });
    showInactive = vi.fn();
    loadFile = vi.fn().mockResolvedValue(undefined);
    constructor(public options: any) {
      mocks.windows.push(this);
    }
    isDestroyed() {
      return this.destroyed;
    }
    on(name: string, handler: (...args: any[]) => void) {
      this.listeners.set(name, handler);
    }
    once(name: string, handler: (...args: any[]) => void) {
      this.listeners.set(name, handler);
    }
    getBounds() {
      return { x: this.options.x, y: this.options.y, width: this.options.width, height: this.options.height };
    }
    destroy() {
      this.destroyed = true;
      this.listeners.get("closed")?.();
    }
  }
  const area = { x: 0, y: 0, width: 1920, height: 1040 };
  return {
    BrowserWindow: FakeWindow,
    ipcMain: {
      handle: (name: string, fn: (...args: any[]) => any) => mocks.handlers.set(name, fn),
      on: (name: string, fn: (...args: any[]) => any) => mocks.events.set(name, fn),
    },
    screen: {
      getCursorScreenPoint: () => mocks.cursor,
      getPrimaryDisplay: () => ({ workArea: area }),
      getDisplayNearestPoint: () => ({ workArea: area }),
    },
  };
});

const main = {
  isDestroyed: () => false,
  webContents: { mainFrame: { url: pathToFileURL(path.resolve("dist/web/index.html")).href }, send: vi.fn() },
};
const event = () => ({ sender: main.webContents, senderFrame: main.webContents.mainFrame });
const invoke = (name: string, ...args: any[]) => mocks.handlers.get(name)!(event(), ...args);
const frame = { trackId: "song", title: "Title", text: "line", translation: "翻译", isPlaying: true, loading: false };

beforeEach(() => {
  destroyDesktopLyrics();
  mocks.cursor = { x: 0, y: 0 };
  mocks.windows.length = 0;
  mocks.prefs.clear();
  mocks.handlers.clear();
  mocks.events.clear();
  mocks.prefs.set("fontSize", 32);
  registerDesktopLyricsHandlers({ getMainWindow: () => main as any });
});
afterEach(() => {
  destroyDesktopLyrics();
  vi.useRealTimers();
});

test("creates a transparent, sandboxed, always-on-top window with a dedicated preload", () => {
  expect(setDesktopLyricsVisible(true)).toMatchObject({ visible: true, locked: false });
  const win = mocks.windows[0];
  expect(win.options).toMatchObject({
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: true,
    resizable: false,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, partition: "desktop-lyrics" },
  });
  expect(win.options.webPreferences.preload).toMatch(/desktop-lyrics-preload\.cjs$/);
  expect(win.loadFile).toHaveBeenCalledWith(path.resolve("dist/web/index.html"), { hash: "desktop-lyrics" });
  win.listeners.get("ready-to-show")();
  expect(win.showInactive).toHaveBeenCalled();
  setDesktopLyricsVisible(true);
  expect(mocks.windows).toHaveLength(1);
});

test("cancels native and page context menus without affecting desktop lyric controls", () => {
  setDesktopLyricsVisible(true);
  const win = mocks.windows[0];
  const nativeEvent = { preventDefault: vi.fn() };
  const pageEvent = { preventDefault: vi.fn() };
  win.listeners.get("system-context-menu")!(nativeEvent, { x: 100, y: 100 });
  const handlePageMenu = win.webContents.on.mock.calls.find(([name]) => name === "context-menu")?.[1];
  expect(handlePageMenu).toBeTypeOf("function");
  handlePageMenu(pageEvent);
  expect(nativeEvent.preventDefault).toHaveBeenCalledOnce();
  expect(pageEvent.preventDefault).toHaveBeenCalledOnce();
  expect(win.setFocusable).not.toHaveBeenCalled();
  expect(getDesktopLyricsState()).toMatchObject({ visible: true, locked: false });
  expect(setDesktopLyricsSize(1000, 220)).toMatchObject({ width: 1000, height: 220 });
  expect(setDesktopLyricsAppearance({ opacity: 0.6, color: "#123456" })).toMatchObject({
    opacity: 0.6,
    color: "#123456",
  });
});

test("lock enables mouse passthrough and can be undone from the main window", () => {
  setDesktopLyricsVisible(true);
  expect(invoke(channel.desktopLyrics.setLocked, true).locked).toBe(true);
  expect(mocks.windows[0].setIgnoreMouseEvents).toHaveBeenLastCalledWith(true, { forward: true });
  expect(mocks.windows[0].setFocusable).toHaveBeenLastCalledWith(false);
  expect(invoke(channel.desktopLyrics.setLocked, false).locked).toBe(false);
  expect(mocks.windows[0].setIgnoreMouseEvents).toHaveBeenLastCalledWith(false, { forward: true });
  setDesktopLyricsLocked(true);
  setDesktopLyricsVisible(false);
  expect(getDesktopLyricsState()).toMatchObject({ visible: false, locked: false });
});

test("font size and position persist while closing/reopening creates only one live window", () => {
  setDesktopLyricsVisible(true);
  setDesktopLyricsFontSize(999);
  expect(getDesktopLyricsState().fontSize).toBe(64);
  setDesktopLyricsFontSize(1);
  expect(getDesktopLyricsState().fontSize).toBe(18);
  expect(() => setDesktopLyricsFontSize(NaN)).toThrow();
  setDesktopLyricsVisible(false);
  expect(mocks.prefs.get("visible")).toBe(false);
  expect(mocks.prefs.get("position")).toEqual({ x: 520, y: 812 });
  setDesktopLyricsVisible(true);
  expect(mocks.windows).toHaveLength(2);
  expect(mocks.windows[0].destroyed).toBe(true);
});

test("only the actual main frame may publish text; untrusted windows and subframes are rejected", () => {
  setDesktopLyricsVisible(true);
  const send = mocks.events.get(channel.desktopLyrics.update)!;
  send(event(), frame);
  expect(mocks.windows[0].webContents.send).toHaveBeenLastCalledWith(channel.desktopLyrics.frame, frame);
  const calls = mocks.windows[0].webContents.send.mock.calls.length;
  send({ sender: {}, senderFrame: {} }, { ...frame, text: "spoof" });
  send({ sender: main.webContents, senderFrame: { ...main.webContents.mainFrame } }, frame);
  const previousUrl = main.webContents.mainFrame.url;
  main.webContents.mainFrame.url = "https://untrusted.invalid/";
  send(event(), frame);
  expect(() => invoke(channel.desktopLyrics.getSnapshot)).toThrow("不允许");
  main.webContents.mainFrame.url = previousUrl;
  expect(mocks.windows[0].webContents.send).toHaveBeenCalledTimes(calls);
});

test("caps text sizes and rejects malformed state requests", () => {
  mocks.events.get(channel.desktopLyrics.update)!(event(), { ...frame, text: "a".repeat(10000) });
  expect(invoke(channel.desktopLyrics.getSnapshot).frame.text.length).toBe(4096);
  expect(() => invoke(channel.desktopLyrics.setVisible, "yes")).toThrow();
  expect(() => invoke(channel.desktopLyrics.setLocked, "yes")).toThrow();
});

test("restores saved visibility at startup and clamps positions to the available screen", () => {
  mocks.prefs.set("visible", true);
  mocks.prefs.set("position", { x: 5000, y: -1000 });
  registerDesktopLyricsHandlers({ getMainWindow: () => main as any });
  expect(getDesktopLyricsState().visible).toBe(true);
  expect(mocks.windows[0].getBounds()).toMatchObject({ x: 1040, y: 0 });
  expect(getDesktopLyricsBounds({ x: -800, y: 0, width: 800, height: 600 }, { x: -900, y: 900 })).toEqual({
    x: -800,
    y: 420,
    width: 800,
    height: 180,
  });
});

test("resizing clamps to the screen and restores the saved size after reopening", () => {
  setDesktopLyricsVisible(true);
  expect(invoke(channel.desktopLyrics.setSize, 1100, 260)).toMatchObject({ width: 1100, height: 260 });
  expect(mocks.windows[0].setBounds).toHaveBeenLastCalledWith({ x: 520, y: 780, width: 1100, height: 260 });
  setDesktopLyricsVisible(false);
  expect(mocks.prefs.get("size")).toEqual({ width: 1100, height: 260 });
  setDesktopLyricsVisible(true);
  expect(mocks.windows[1].getBounds()).toMatchObject({ width: 1100, height: 260 });
  expect(setDesktopLyricsSize(99999, 99999)).toMatchObject({ width: 1920, height: 1040 });
  expect(setDesktopLyricsSize(10, 10)).toMatchObject({ width: 480, height: 160 });
});

test("locked windows cannot resize and invalid size requests are rejected", () => {
  setDesktopLyricsVisible(true);
  expect(() => invoke(channel.desktopLyrics.setSize, NaN, 180)).toThrow("无效");
  expect(() => invoke(channel.desktopLyrics.setSize, 880, "180")).toThrow("无效");
  setDesktopLyricsLocked(true);
  expect(() => setDesktopLyricsSize(1000, 220)).toThrow("解锁");
});

test("persists validated color and opacity, including fully transparent lyrics", () => {
  expect(invoke(channel.desktopLyrics.setAppearance, { color: "#12ABCD", opacity: 0.35 })).toMatchObject({
    color: "#12abcd",
    opacity: 0.35,
  });
  setDesktopLyricsVisible(true);
  setDesktopLyricsVisible(false);
  setDesktopLyricsVisible(true);
  expect(getDesktopLyricsState()).toMatchObject({ color: "#12abcd", opacity: 0.35 });
  expect(setDesktopLyricsAppearance({ opacity: -1 }).opacity).toBe(0);
  expect(setDesktopLyricsAppearance({ opacity: 5 }).opacity).toBe(1);
});

test("appearance requests reject invalid values atomically and do not persist unexpected keys", () => {
  setDesktopLyricsAppearance({ color: "#112233", opacity: 0.5 });
  expect(() => setDesktopLyricsAppearance({ color: "url(https://untrusted.invalid)", opacity: 0.1 })).toThrow();
  expect(getDesktopLyricsState()).toMatchObject({ color: "#112233", opacity: 0.5 });
  expect(() => setDesktopLyricsAppearance({ opacity: Infinity })).toThrow();
  expect(() => invoke(channel.desktopLyrics.setAppearance, null)).toThrow();
  invoke(channel.desktopLyrics.setAppearance, { color: "#abcdef", unknown: "ignored" });
  expect(mocks.prefs.has("unknown")).toBe(false);
  expect(
    getDesktopLyricsBounds({ x: 0, y: 0, width: 320, height: 120 }, undefined, { width: 900, height: 500 }),
  ).toEqual({ x: 0, y: 0, width: 320, height: 120 });
});

test("hover follows the whole native drag region without DOM events and only sends changes", () => {
  vi.useFakeTimers();
  setDesktopLyricsVisible(true);
  const win = mocks.windows[0];
  expect(invoke(channel.desktopLyrics.getSnapshot).hovered).toBe(false);
  // Center of the lyric text, well away from the toolbar and resize edges.
  mocks.cursor = { x: 960, y: 920 };
  vi.advanceTimersByTime(80);
  expect(win.webContents.send).toHaveBeenLastCalledWith(channel.desktopLyrics.hover, true);
  const calls = win.webContents.send.mock.calls.length;
  vi.advanceTimersByTime(800);
  expect(win.webContents.send).toHaveBeenCalledTimes(calls);
  mocks.cursor = { x: 1400, y: 920 };
  vi.advanceTimersByTime(80);
  expect(win.webContents.send).toHaveBeenLastCalledWith(channel.desktopLyrics.hover, false);
  expect(main.webContents.send.mock.calls.some(([name]) => name === channel.desktopLyrics.hover)).toBe(false);
});

test("hover handles moved windows on negative-coordinate displays and right/bottom boundaries", () => {
  vi.useFakeTimers();
  setDesktopLyricsVisible(true);
  const win = mocks.windows[0];
  Object.assign(win.options, { x: -1200, y: -200 });
  mocks.cursor = { x: -1200, y: -200 };
  vi.advanceTimersByTime(80);
  expect(invoke(channel.desktopLyrics.getSnapshot).hovered).toBe(true);
  mocks.cursor.x = -320;
  vi.advanceTimersByTime(80);
  expect(invoke(channel.desktopLyrics.getSnapshot).hovered).toBe(false);
  mocks.cursor = { x: -800, y: -20 };
  vi.advanceTimersByTime(80);
  expect(invoke(channel.desktopLyrics.getSnapshot).hovered).toBe(false);
  mocks.cursor.y = -21;
  vi.advanceTimersByTime(80);
  expect(invoke(channel.desktopLyrics.getSnapshot).hovered).toBe(true);
  // Moving the window away must hide controls even if the cursor stays still.
  win.options.x = 0;
  vi.advanceTimersByTime(80);
  expect(invoke(channel.desktopLyrics.getSnapshot).hovered).toBe(false);
});

test("lock resets hover immediately and native hover polling stops when the overlay closes", () => {
  vi.useFakeTimers();
  mocks.cursor = { x: 960, y: 920 };
  setDesktopLyricsVisible(true);
  expect(invoke(channel.desktopLyrics.getSnapshot).hovered).toBe(true);
  setDesktopLyricsLocked(true);
  expect(invoke(channel.desktopLyrics.getSnapshot).hovered).toBe(false);
  setDesktopLyricsLocked(false);
  expect(invoke(channel.desktopLyrics.getSnapshot).hovered).toBe(true);
  expect(vi.getTimerCount()).toBe(1);
  // Also exercise native close, not only the app's explicit destroy path.
  mocks.windows[0].destroy();
  expect(vi.getTimerCount()).toBe(0);
  setDesktopLyricsVisible(true);
  expect(vi.getTimerCount()).toBe(1);
  destroyDesktopLyrics();
  expect(vi.getTimerCount()).toBe(0);
});
