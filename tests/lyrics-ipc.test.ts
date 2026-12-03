import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { channel } from "../electron/ipc/channel";
import { registerLyricsHandlers } from "../electron/ipc/lyrics";

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (...args: any[]) => any>(),
  showSaveDialog: vi.fn(),
  store: { store: {} as Record<string, MusicLyrics>, set: vi.fn() },
}));
vi.mock("electron", () => ({
  ipcMain: { handle: (key: string, handler: (...args: any[]) => any) => mocks.handlers.set(key, handler) },
  dialog: { showSaveDialog: mocks.showSaveDialog },
}));
vi.mock("../electron/store", () => ({ lyricsCacheStore: mocks.store }));
vi.mock("../electron/ipc/api/netease-lyric", () => ({ getLyricsByNetease: vi.fn(), getSongByNetease: vi.fn() }));
vi.mock("../electron/ipc/api/lrclib-lyric", () => ({ getLyricsByLrclib: vi.fn() }));

let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(path.join(tmpdir(), "biu-lyrics-test-"));
  mocks.handlers.clear();
  mocks.store.store = {};
  mocks.store.set.mockImplementation(value => Object.assign(mocks.store.store, value));
  registerLyricsHandlers({ getMainWindow: () => main as any });
});
afterEach(async () => {
  await rm(directory, { recursive: true, force: true });
});
const main = {
  isDestroyed: () => false,
  webContents: { mainFrame: { url: pathToFileURL(path.resolve("dist/web/index.html")).href } },
};
const event = () => ({ sender: main.webContents, senderFrame: main.webContents.mainFrame });
const invoke = (name: string, ...args: unknown[]) => mocks.handlers.get(name)!(event(), ...args);

test("updates one track while preserving preferences and other songs", () => {
  mocks.store.store = { "local-a": { offset: 200, fontSize: 24, source: "netease" }, "audio-1": { lyrics: "other" } };
  invoke(channel.lyrics.setCache, "local-a", { lyrics: "[00:01]selected", source: "lrclib" });
  expect(invoke(channel.lyrics.getCache, "local-a")).toEqual({
    offset: 200,
    fontSize: 24,
    source: "lrclib",
    lyrics: "[00:01]selected",
  });
  expect(invoke(channel.lyrics.getCache, "audio-1")).toEqual({ lyrics: "other" });
});

test.each([true, false])("writes lyrics as UTF-8 using the user-selected location (timed: %s)", async timed => {
  const filePath = path.join(directory, timed ? "song.lrc" : "song.txt");
  mocks.showSaveDialog.mockResolvedValue({ canceled: false, filePath });
  const content = timed ? "[00:01.000]歌词\n[00:01.000]翻译" : "纯文本歌词";
  expect(await invoke(channel.lyrics.saveFile, { title: "Song", content, timed })).toBe(filePath);
  expect(await readFile(filePath, "utf8")).toBe(content);
  expect(mocks.showSaveDialog).toHaveBeenCalledWith(
    main,
    expect.objectContaining({ defaultPath: timed ? "Song.lrc" : "Song.txt" }),
  );
});

test("canceling the save dialog returns null", async () => {
  mocks.showSaveDialog.mockResolvedValue({ canceled: true });
  expect(await invoke(channel.lyrics.saveFile, { title: "Song", content: "lyrics", timed: true })).toBeNull();
});

test("cleans invalid filename characters before opening the dialog", async () => {
  mocks.showSaveDialog.mockResolvedValue({ canceled: true });
  await invoke(channel.lyrics.saveFile, { title: "A/B:C?\n", content: "lyrics", timed: true });
  expect(mocks.showSaveDialog).toHaveBeenCalledWith(main, expect.objectContaining({ defaultPath: "A_B_C__.lrc" }));
});

test("rejects empty lyrics and propagates write errors", async () => {
  await expect(invoke(channel.lyrics.saveFile, { title: "Song", content: " ", timed: true })).rejects.toThrow(
    "没有可保存的歌词",
  );
  expect(mocks.showSaveDialog).not.toHaveBeenCalled();
  mocks.showSaveDialog.mockResolvedValue({ canceled: false, filePath: path.join(directory, "missing", "song.lrc") });
  await expect(invoke(channel.lyrics.saveFile, { title: "Song", content: "lyrics", timed: true })).rejects.toThrow();
});

test("rejects foreign windows, subframes and remote navigation before accessing data", async () => {
  const foreign = { sender: { mainFrame: {} }, senderFrame: {} };
  const subframe = { sender: main.webContents, senderFrame: { url: main.webContents.mainFrame.url } };
  for (const request of [foreign, subframe]) {
    expect(() => mocks.handlers.get(channel.lyrics.getCache)!(request, "local-a")).toThrow("不允许");
    await expect(
      mocks.handlers.get(channel.lyrics.saveFile)!(request, { title: "Song", content: "lyrics", timed: true }),
    ).rejects.toThrow("不允许");
  }
  const previous = main.webContents.mainFrame.url;
  try {
    main.webContents.mainFrame.url = "https://untrusted.invalid/";
    expect(() => invoke(channel.lyrics.getCache, "local-a")).toThrow("不允许");
  } finally {
    main.webContents.mainFrame.url = previous;
  }
  expect(mocks.store.set).not.toHaveBeenCalled();
  expect(mocks.showSaveDialog).not.toHaveBeenCalled();
});

test("validates cache keys and values atomically and discards unknown fields", () => {
  for (const key of ["__proto__", "constructor", "prototype", "track.nested", "", 123]) {
    expect(() => invoke(channel.lyrics.setCache, key, { lyrics: "text" })).toThrow();
  }
  for (const value of [
    null,
    [],
    { lyrics: {} },
    { lyrics: "x".repeat(1_000_001) },
    { offset: Infinity },
    { source: "invalid" },
  ]) {
    expect(() => invoke(channel.lyrics.setCache, "local-a", value)).toThrow();
  }
  expect(mocks.store.set).not.toHaveBeenCalled();
  invoke(channel.lyrics.setCache, "local-a", { lyrics: "valid", unexpected: "ignored" });
  expect(invoke(channel.lyrics.getCache, "local-a")).toEqual({ lyrics: "valid" });
  mocks.store.store["local-b"] = { lyrics: 42 } as any;
  expect(invoke(channel.lyrics.getCache, "local-b")).toBeUndefined();
});

test("rejects malformed export parameters and excessive content before opening a dialog", async () => {
  for (const params of [
    null,
    {},
    { title: 12, content: "lyrics", timed: true },
    { title: "Song", content: "x".repeat(1_000_001), timed: true },
  ]) {
    await expect(invoke(channel.lyrics.saveFile, params)).rejects.toThrow();
  }
  expect(mocks.showSaveDialog).not.toHaveBeenCalled();
});

test("handles Windows reserved filenames and limits long Unicode names", async () => {
  mocks.showSaveDialog.mockResolvedValue({ canceled: true });
  await invoke(channel.lyrics.saveFile, { title: "CON", content: "lyrics", timed: false });
  expect(mocks.showSaveDialog).toHaveBeenLastCalledWith(main, expect.objectContaining({ defaultPath: "_CON.txt" }));
  await invoke(channel.lyrics.saveFile, { title: "歌".repeat(500), content: "lyrics", timed: true });
  const filename = mocks.showSaveDialog.mock.calls.at(-1)![1].defaultPath;
  expect(filename).toBe(`${"歌".repeat(60)}.lrc`);
});
