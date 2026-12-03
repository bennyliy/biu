import { beforeEach, describe, expect, test, vi } from "vitest";

import {
  findOnlineLyrics,
  getLyricsCacheKey,
  getLyricsExportText,
  parseLyrics,
  serializeLyrics,
} from "@/common/utils/lyrics";

const api = {
  searchNeteaseSongs: vi.fn<ElectronAPI["searchNeteaseSongs"]>(),
  getNeteaseLyrics: vi.fn<ElectronAPI["getNeteaseLyrics"]>(),
  searchLrclibLyrics: vi.fn<ElectronAPI["searchLrclibLyrics"]>(),
};

beforeEach(() => {
  window.electron = api as unknown as ElectronAPI;
  api.searchNeteaseSongs.mockResolvedValue({ result: { songs: [] } });
  api.searchLrclibLyrics.mockResolvedValue([]);
});

describe("lyrics identity and text", () => {
  test("keeps existing video cache keys and separates local and audio tracks", () => {
    expect(getLyricsCacheKey({ id: "a", bvid: "BV1", cid: "2" })).toBe("BV1-2");
    expect(getLyricsCacheKey({ id: "a", sid: 1 })).toBe("audio-1");
    expect(getLyricsCacheKey({ id: "a", source: "local" })).toBe("local-a");
    expect(getLyricsCacheKey({ id: "b", source: "local" })).toBe("local-b");
    expect(getLyricsCacheKey()).toBeUndefined();
  });

  test("parses multiple timestamps, precision, metadata and plain lyrics", () => {
    expect(parseLyrics("[ti:Title]\n[00:02.5][00:01.05]hello\n[00:03.123]world")).toEqual([
      { time: 1050, text: "hello" },
      { time: 2500, text: "hello" },
      { time: 3123, text: "world" },
    ]);
    expect(parseLyrics("[ar:Artist]\nfirst\nsecond")).toEqual([
      { time: -1, text: "first" },
      { time: -1, text: "second" },
    ]);
    expect(parseLyrics("[ti:Title]\n\n")).toEqual([]);
  });

  test("exports synchronized original and translated lyrics in timestamp order with offset", () => {
    expect(
      getLyricsExportText({
        lyrics: "[00:01.5]hello\n[00:03]world",
        tLyrics: "[00:01.5]你好\n[00:03]世界",
        offset: 200,
      }),
    ).toEqual({
      timed: true,
      content: "[offset:200]\n[00:01.500]hello\n[00:01.500]你好\n[00:03.000]world\n[00:03.000]世界",
    });
  });

  test("exports plain text without fabricated timestamps", () => {
    expect(getLyricsExportText({ lyrics: "first\nsecond", offset: 200 })).toEqual({
      timed: false,
      content: "first\nsecond",
    });
    const lines = [{ time: 1250, text: "字幕" }];
    expect(parseLyrics(serializeLyrics(lines))).toEqual(lines);
    expect(serializeLyrics([{ time: 59999.6, text: "boundary" }])).toBe("[01:00.000]boundary");
    expect(parseLyrics(42 as any)).toEqual([]);
  });
});

describe("automatic online search", () => {
  test("uses the first valid match when multiple results exist", async () => {
    api.searchNeteaseSongs.mockResolvedValue({
      result: {
        songs: [
          { id: 1, name: "first" },
          { id: 2, name: "second" },
        ],
      },
    });
    api.getNeteaseLyrics.mockResolvedValue({ lrc: { lyric: "[00:01]first" }, tlyric: { lyric: "[00:01]翻译" } });
    expect(await findOnlineLyrics(" Song ")).toMatchObject({ source: "netease", sourceId: 1, lyrics: "[00:01]first" });
    expect(api.getNeteaseLyrics).toHaveBeenCalledTimes(1);
    expect(api.searchLrclibLyrics).not.toHaveBeenCalled();
    expect(api.searchNeteaseSongs).toHaveBeenCalledWith(expect.objectContaining({ s: "Song" }));
  });

  test("skips unavailable or empty lyrics", async () => {
    api.searchNeteaseSongs.mockResolvedValue({ result: { songs: [{ id: 1 }, { id: 2 }, { id: 3 }] } });
    api.getNeteaseLyrics
      .mockRejectedValueOnce(new Error("unavailable"))
      .mockResolvedValueOnce({ lrc: { lyric: "[ti:metadata only]" } })
      .mockResolvedValueOnce({ lrc: { lyric: "[00:01]third" } });
    expect(await findOnlineLyrics("Song")).toMatchObject({ sourceId: 3 });
  });

  test("falls back to LrcLib on provider failure and uses the first valid result", async () => {
    api.searchNeteaseSongs.mockRejectedValue(new Error("network"));
    api.searchLrclibLyrics.mockResolvedValue([
      { id: 1 },
      { id: 2, syncedLyrics: "[00:01]second" },
      { id: 3, syncedLyrics: "[00:01]third" },
    ]);
    expect(await findOnlineLyrics("Song")).toMatchObject({ source: "lrclib", sourceId: 2 });
  });

  test("supports plain lyrics and returns null for empty or failed searches", async () => {
    api.searchLrclibLyrics.mockResolvedValue([{ id: 1, plainLyrics: "plain lyrics" }]);
    expect(await findOnlineLyrics("Song")).toMatchObject({ lyrics: "plain lyrics" });
    api.searchLrclibLyrics.mockRejectedValue(new Error("network"));
    expect(await findOnlineLyrics("Song")).toBeNull();
    expect(await findOnlineLyrics(" ")).toBeNull();
  });

  test("stops searching once the song has changed", async () => {
    api.searchNeteaseSongs.mockResolvedValue({ result: { songs: [{ id: 1 }] } });
    expect(await findOnlineLyrics("Song", () => true)).toBeNull();
    expect(api.getNeteaseLyrics).not.toHaveBeenCalled();
    expect(api.searchLrclibLyrics).not.toHaveBeenCalled();
  });
});
