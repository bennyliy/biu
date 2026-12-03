import type { IpcMainInvokeEvent } from "electron";

import { dialog, ipcMain } from "electron";
import { writeFile } from "node:fs/promises";
import { z } from "zod";

import type { IpcHandlerProps } from "./types";

import { lyricsCacheStore } from "../store";
import { isTrustedRenderer } from "../trusted-renderer";
import { getLyricsByLrclib } from "./api/lrclib-lyric";
import { getLyricsByNetease, getSongByNetease } from "./api/netease-lyric";
import { channel } from "./channel";

const text = z.string().max(1_000_000);
const query = z.string().trim().min(1).max(1000);
const cacheKey = z
  .string()
  .regex(/^[a-zA-Z0-9_-]{1,512}$/)
  .refine(key => !["__proto__", "constructor", "prototype"].includes(key));
const lyricsSchema = z.object({
  lyrics: text.optional(),
  tLyrics: text.optional(),
  title: z.string().max(1000).optional(),
  source: z.enum(["netease", "lrclib", "bilibili"]).optional(),
  sourceId: z.number().int().nonnegative().optional(),
  fontSize: z.number().min(12).max(64).optional(),
  offset: z.number().min(-3_600_000).max(3_600_000).optional(),
});
const readCache = (key: string) => lyricsSchema.safeParse(lyricsCacheStore.store[key]).data;

export function registerLyricsHandlers({ getMainWindow }: IpcHandlerProps) {
  const requireMain = (event: IpcMainInvokeEvent) => {
    if (!isTrustedRenderer(event, [getMainWindow()])) throw new Error("不允许的歌词请求来源");
  };
  ipcMain.handle(channel.lyrics.searchNeteaseSongs, (event, params: unknown) => {
    requireMain(event);
    return getSongByNetease(
      z
        .object({
          s: query,
          type: z.literal(1),
          limit: z.number().int().min(1).max(50),
          offset: z.number().int().min(0).max(10000),
        })
        .parse(params),
    );
  });

  ipcMain.handle(channel.lyrics.getNeteaseLyrics, (event, params: unknown) => {
    requireMain(event);
    return getLyricsByNetease(z.object({ id: z.number().int().positive() }).parse(params));
  });

  ipcMain.handle(channel.lyrics.searchLrclib, (event, params: unknown) => {
    requireMain(event);
    return getLyricsByLrclib(
      z
        .object({
          q: query,
          track_name: query.optional(),
          artist_name: query.optional(),
          album_name: query.optional(),
        })
        .parse(params),
    );
  });

  ipcMain.handle(channel.lyrics.getCache, (event, key: unknown) => {
    requireMain(event);
    return readCache(cacheKey.parse(key));
  });
  ipcMain.handle(channel.lyrics.setCache, (event, key: unknown, value: unknown) => {
    requireMain(event);
    const name = cacheKey.parse(key);
    const patch = lyricsSchema.parse(value);
    lyricsCacheStore.set({ [name]: { ...readCache(name), ...patch } });
  });

  ipcMain.handle(channel.lyrics.saveFile, async (event, params: unknown) => {
    requireMain(event);
    const { title, content, timed } = z
      .object({ title: z.string().max(1000), content: text, timed: z.boolean() })
      .parse(params);
    if (!content.trim()) throw new Error("没有可保存的歌词");
    const extension = timed ? "lrc" : "txt";
    const cleaned = title
      .replace(/[<>:"/\\|?*]/g, "_")
      .replace(/\p{Cc}/gu, "_")
      .trim();
    let name =
      Array.from(cleaned)
        .slice(0, 60)
        .join("")
        .replace(/[. ]+$/, "") || "歌词";
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name)) name = `_${name}`;
    const win = getMainWindow();
    if (!win || win.isDestroyed()) throw new Error("播放器窗口已关闭");
    const { canceled, filePath } = await dialog.showSaveDialog(win, {
      title: "保存歌词到本地",
      defaultPath: `${name}.${extension}`,
      filters: [{ name: timed ? "LRC 歌词" : "文本歌词", extensions: [extension] }],
    });
    if (canceled || !filePath) return null;
    await writeFile(filePath, content, "utf8");
    return filePath;
  });
}
