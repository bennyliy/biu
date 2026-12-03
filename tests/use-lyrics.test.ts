import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { PlayData } from "@/store/play-list";

import { useLyrics } from "@/common/hooks/use-lyrics";
import { getLyricsByBili } from "@/components/lyrics/get-lyrics";

const live = vi.hoisted(() => ({ item: undefined as PlayData | undefined }));
vi.mock("@/store/play-list", () => ({ usePlayList: { getState: () => ({ getPlayItem: () => live.item }) } }));
vi.mock("@/components/lyrics/get-lyrics", () => ({ getLyricsByBili: vi.fn() }));

const local: PlayData = { id: "a", source: "local", type: "audio", title: "Local song" };
const api = {
  getCachedLyrics: vi.fn<ElectronAPI["getCachedLyrics"]>(),
  cacheLyrics: vi.fn<ElectronAPI["cacheLyrics"]>(),
  searchNeteaseSongs: vi.fn<ElectronAPI["searchNeteaseSongs"]>(),
  getNeteaseLyrics: vi.fn<ElectronAPI["getNeteaseLyrics"]>(),
  searchLrclibLyrics: vi.fn<ElectronAPI["searchLrclibLyrics"]>(),
};
let root: Root;
let result: ReturnType<typeof useLyrics>;
function Probe({ item }: { item?: PlayData }) {
  result = useLyrics(item);
  return null;
}
async function render(item?: PlayData) {
  live.item = item;
  await act(async () => {
    root.render(createElement(Probe, { item }));
  });
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => {
    resolve = done;
  });
  return { promise, resolve };
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  window.electron = api as unknown as ElectronAPI;
  api.getCachedLyrics.mockResolvedValue(undefined);
  api.cacheLyrics.mockResolvedValue(undefined);
  api.searchNeteaseSongs.mockResolvedValue({ result: { songs: [{ id: 1, name: "first" }] } });
  api.getNeteaseLyrics.mockResolvedValue({ lrc: { lyric: "[00:01]automatic" } });
  api.searchLrclibLyrics.mockResolvedValue([]);
  root = createRoot(document.createElement("div"));
});
afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  vi.unstubAllGlobals();
});

test.each([local, { id: "au", sid: 123, type: "audio", title: "Online song" } as PlayData])(
  "automatically searches and caches lyrics for $title without a video cid",
  async item => {
    await render(item);
    expect(result.data).toMatchObject({ lyrics: "[00:01]automatic", source: "netease" });
    expect(result.isLoading).toBe(false);
    expect(api.cacheLyrics).toHaveBeenCalled();
  },
);

test("restores the selected lyrics and preferences without searching again", async () => {
  api.getCachedLyrics.mockResolvedValue({ lyrics: "[00:01]chosen", source: "lrclib", offset: 300, fontSize: 24 });
  await render(local);
  expect(result.data).toMatchObject({ source: "lrclib", offset: 300, fontSize: 24 });
  expect(api.searchNeteaseSongs).not.toHaveBeenCalled();
});

test("a slow result from the previous song cannot overwrite the current song", async () => {
  const pending = deferred<GetLyricsByNeteaseResponse>();
  api.getNeteaseLyrics.mockReturnValueOnce(pending.promise);
  await render(local);
  await render({ ...local, id: "b", title: "Next song" });
  expect(result.data?.lyrics).toBe("[00:01]automatic");
  await act(async () => {
    pending.resolve({ lrc: { lyric: "[00:01]old song" } });
  });
  expect(result.data?.lyrics).toBe("[00:01]automatic");
  expect(api.cacheLyrics.mock.calls.some(([key]) => key === "local-a")).toBe(false);
});

test("manual selection wins over an in-flight automatic search and is cached", async () => {
  const pending = deferred<GetLyricsByNeteaseResponse>();
  api.getNeteaseLyrics.mockReturnValueOnce(pending.promise);
  await render(local);
  await act(async () => {
    expect(await result.adoptLyrics("local-a", { lyrics: "[00:01]manual", source: "lrclib" })).toBe(true);
  });
  await act(async () => {
    pending.resolve({ lrc: { lyric: "[00:01]automatic old" } });
  });
  expect(result.data).toMatchObject({ lyrics: "[00:01]manual", source: "lrclib" });
  expect(api.cacheLyrics).toHaveBeenLastCalledWith("local-a", { lyrics: "[00:01]manual", source: "lrclib" });
});

test("rejects a preview selection belonging to the previous song", async () => {
  await render(local);
  await render({ ...local, id: "b" });
  await act(async () => {
    expect(await result.adoptLyrics("local-a", { lyrics: "wrong song" })).toBe(false);
  });
  expect(result.data?.lyrics).toBe("[00:01]automatic");
});

test("falls back to Bilibili subtitles when online searches have no matches", async () => {
  api.searchNeteaseSongs.mockResolvedValue({ result: { songs: [] } });
  vi.mocked(getLyricsByBili).mockResolvedValue([{ time: 1200, text: "subtitle" }]);
  await render({ id: "mv", type: "mv", title: "Video", bvid: "BV1", cid: "2" });
  expect(result.data).toMatchObject({ lyrics: "[00:01.200]subtitle", source: "bilibili" });
});
