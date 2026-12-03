import { describe, expect, test } from "vitest";

import { getDesktopLyricsFrame } from "@/common/utils/desktop-lyrics";

const item = { id: "local-a", title: "Song", type: "audio", source: "local" } as const;

describe("desktop lyrics synchronization", () => {
  test("uses playback time, offset and matching translations", () => {
    const data = { lyrics: "[00:01]first\n[00:02]second", tLyrics: "[00:01]第一句\n[00:02]第二句", offset: 500 };
    expect(getDesktopLyricsFrame(item, data, 1.5, true, false)).toEqual({
      trackId: "local-a",
      title: "Song",
      text: "second",
      translation: "第二句",
      isPlaying: true,
      loading: false,
    });
    expect(getDesktopLyricsFrame(item, data, 1.5, false, false).text).toBe("second");
  });

  test("seeking backwards and changing tracks immediately changes the displayed line", () => {
    const data = { lyrics: "[00:01]first\n[00:20]last" };
    expect(getDesktopLyricsFrame(item, data, 20, true, false).text).toBe("last");
    expect(getDesktopLyricsFrame(item, data, 2, true, false).text).toBe("first");
    expect(getDesktopLyricsFrame({ ...item, id: "local-b", title: "Next" }, undefined, 0, true, true)).toMatchObject({
      trackId: "local-b",
      title: "Next",
      text: "正在检索歌词…",
    });
  });

  test("supports translation-only and plain-text lyrics without inventing timing", () => {
    expect(getDesktopLyricsFrame(item, { tLyrics: "[00:01]translation only" }, 1, true, false)).toMatchObject({
      text: "translation only",
      translation: "",
    });
    expect(getDesktopLyricsFrame(item, { lyrics: "plain lyrics" }, 20, true, false).text).toBe("plain lyrics");
    expect(
      getDesktopLyricsFrame(item, { lyrics: "first\nsecond\nthird", tLyrics: "第一句\n第二句" }, 20, true, false),
    ).toMatchObject({
      text: "first   second   third",
      translation: "第一句   第二句",
    });
  });

  test("shows useful empty states and never sends the original music URL", () => {
    expect(getDesktopLyricsFrame(undefined, undefined, 0, false, false).text).toBe("暂无播放内容");
    expect(getDesktopLyricsFrame(item, undefined, 0, false, false)).toMatchObject({
      text: "Song",
      translation: "暂无歌词，可在播放器中搜索",
    });
    expect(
      getDesktopLyricsFrame({ ...item, audioUrl: "file:///private/music.mp3" }, undefined, 0, false, false),
    ).not.toHaveProperty("audioUrl");
  });
});
