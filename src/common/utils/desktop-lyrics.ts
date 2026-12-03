import type { PlayData } from "@/store/play-list";

import { parseLyrics } from "./lyrics";

export function parseDesktopLyrics(data?: MusicLyrics) {
  const original = parseLyrics(data?.lyrics || data?.tLyrics);
  const translation = data?.lyrics ? parseLyrics(data.tLyrics) : [];
  return {
    original,
    translation: new Map(translation.map(line => [line.time, line.text])),
    plainText: original[0]?.time < 0 ? original.map(line => line.text).join("   ") : "",
    plainTranslation: translation[0]?.time < 0 ? translation.map(line => line.text).join("   ") : "",
  };
}

export function getDesktopLyricsFrame(
  item: PlayData | undefined,
  data: MusicLyrics | undefined,
  currentTime: number,
  isPlaying: boolean,
  loading: boolean,
  parsed = parseDesktopLyrics(data),
): DesktopLyricsFrame {
  const title = item?.pageTitle || item?.title || "Biu 桌面歌词";
  const { original } = parsed;
  const time = currentTime * 1000 + (data?.offset ?? 0);
  const index = Math.max(
    0,
    original.findLastIndex(line => line.time >= 0 && line.time <= time),
  );
  const line = original[index];
  const translation = parsed.plainText ? parsed.plainTranslation : line ? parsed.translation.get(line.time) || "" : "";
  return {
    trackId: item?.id,
    title,
    text: parsed.plainText || line?.text || (loading ? "正在检索歌词…" : item ? title : "暂无播放内容"),
    translation: line ? translation : item && !loading ? "暂无歌词，可在播放器中搜索" : "",
    isPlaying,
    loading,
  };
}
