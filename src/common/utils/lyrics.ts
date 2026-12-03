import type { PlayData } from "@/store/play-list";

export const lyricsSourceLabels: Record<LyricsSource, string> = {
  netease: "网易云",
  lrclib: "LrcLib",
  bilibili: "B站字幕",
};

export function getLyricsCacheKey(item?: Pick<PlayData, "id" | "source" | "sid" | "bvid" | "cid">) {
  if (!item) return undefined;
  if (item.source === "local") return `local-${item.id}`;
  if (item.bvid && item.cid) return `${item.bvid}-${item.cid}`;
  if (item.sid !== undefined) return `audio-${item.sid}`;
  return item.id ? `track-${item.id}` : undefined;
}

export function parseLyrics(raw?: string | null): LyricLine[] {
  if (typeof raw !== "string" || !raw.trim()) return [];
  const result: LyricLine[] = [];
  const plain: LyricLine[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const tags = [...line.matchAll(/\[(\d+):(\d{1,2})(?:\.(\d{1,3}))?\]/g)];
    const text = line.replace(/\[\d+:\d{1,2}(?:\.\d{1,3})?\]/g, "").trim();
    if (!text || /^\[[a-z]+:/i.test(text)) continue;
    if (!tags.length) plain.push({ time: -1, text });
    for (const tag of tags) {
      result.push({
        time: Number(tag[1]) * 60000 + Number(tag[2]) * 1000 + Number((tag[3] || "").padEnd(3, "0")),
        text,
      });
    }
  }
  return result.length ? result.toSorted((a, b) => a.time - b.time) : plain;
}

export function serializeLyrics(lines: LyricLine[]) {
  return lines
    .map(({ time, text }) => {
      if (time < 0) return text;
      const timestamp = Math.round(time);
      const minutes = Math.floor(timestamp / 60000)
        .toString()
        .padStart(2, "0");
      const seconds = Math.floor((timestamp % 60000) / 1000)
        .toString()
        .padStart(2, "0");
      const millis = (timestamp % 1000).toString().padStart(3, "0");
      return `[${minutes}:${seconds}.${millis}]${text}`;
    })
    .join("\n");
}

export function getLyricsExportText(data: MusicLyrics) {
  const original = parseLyrics(data.lyrics);
  const translation = parseLyrics(data.tLyrics);
  const lines = [...original, ...translation];
  const timed = original.some(line => line.time >= 0);
  const text = serializeLyrics(timed ? lines.toSorted((a, b) => a.time - b.time) : lines);
  return { content: timed && data.offset ? `[offset:${data.offset}]\n${text}` : text, timed };
}

export async function findOnlineLyrics(
  query: string,
  isCanceled: () => boolean = () => false,
): Promise<MusicLyrics | null> {
  if (!query.trim()) return null;
  try {
    const response = await window.electron.searchNeteaseSongs({ s: query.trim(), type: 1, limit: 20, offset: 0 });
    for (const song of response?.result?.songs ?? []) {
      if (isCanceled()) return null;
      if (song.id === undefined) continue;
      try {
        const result = await window.electron.getNeteaseLyrics({ id: song.id });
        const lyrics = result?.lrc?.lyric?.trim() || result?.klyric?.lyric?.trim();
        if (parseLyrics(lyrics).length) {
          return {
            lyrics,
            tLyrics: result?.tlyric?.lyric?.trim(),
            source: "netease",
            sourceId: song.id,
            title: song.name,
          };
        }
      } catch {
        // 单个候选不可用时继续尝试后续结果。
      }
    }
  } catch {
    // 当前来源不可用时继续检索另一个来源。
  }
  if (isCanceled()) return null;
  try {
    const songs = await window.electron.searchLrclibLyrics({ q: query.trim() });
    for (const song of songs ?? []) {
      const lyrics = song.syncedLyrics?.trim() || song.plainLyrics?.trim();
      if (parseLyrics(lyrics).length) {
        return { lyrics, source: "lrclib", sourceId: song.id, title: song.trackName || song.name };
      }
    }
  } catch {
    // 两个来源均未命中时由调用方显示空状态或字幕。
  }
  return null;
}
