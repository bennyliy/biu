import { useCallback, useEffect, useRef, useState } from "react";

import type { PlayData } from "@/store/play-list";

import { findOnlineLyrics, getLyricsCacheKey, parseLyrics, serializeLyrics } from "@/common/utils/lyrics";
import { getLyricsByBili } from "@/components/lyrics/get-lyrics";
import { usePlayList } from "@/store/play-list";

export function useLyrics(item?: PlayData) {
  const key = getLyricsCacheKey(item);
  const query = item?.pageTitle || item?.title || "";
  const bvid = item?.bvid;
  const cid = item?.cid;
  const aid = item?.aid;
  const versionRef = useRef(0);
  const [state, setState] = useState<{ key?: string; data?: MusicLyrics; loading: boolean }>({ loading: false });

  useEffect(() => {
    const version = ++versionRef.current;
    let canceled = false;
    const isCanceled = () => canceled || versionRef.current !== version;
    setState({ key, loading: Boolean(key) });
    if (!key) return;

    const load = async () => {
      let cached: MusicLyrics | undefined;
      try {
        try {
          cached = await window.electron.getCachedLyrics(key);
        } catch {
          // 缓存读取失败仍可在线检索。
        }
        if (isCanceled()) return;
        if (parseLyrics(cached?.lyrics).length || parseLyrics(cached?.tLyrics).length) {
          setState({ key, data: cached, loading: false });
          return;
        }

        let data = await findOnlineLyrics(query, isCanceled);
        if (isCanceled()) return;
        if (!data && bvid && cid && Number.isFinite(Number(cid))) {
          try {
            const lines = await getLyricsByBili({ bvid, cid: Number(cid), aid: aid ? Number(aid) : undefined });
            if (lines?.length) data = { lyrics: serializeLyrics(lines), source: "bilibili" };
          } catch {
            // 在线歌词和字幕均不可用时显示空状态。
          }
        }
        if (isCanceled()) return;
        const nextData = data ? { ...cached, ...data } : cached;
        setState({ key, data: nextData, loading: false });
        if (data) {
          try {
            await window.electron.cacheLyrics(key, nextData!);
          } catch {
            // 自动缓存失败不影响本次显示。
          }
        }
      } finally {
        if (!isCanceled()) setState(current => ({ ...current, loading: false }));
      }
    };
    void load();
    return () => {
      canceled = true;
    };
  }, [key, query, bvid, cid, aid]);

  const adoptLyrics = useCallback(async (targetKey: string, data: MusicLyrics) => {
    if (getLyricsCacheKey(usePlayList.getState().getPlayItem()) !== targetKey) return false;
    // 手动选择优先于仍在进行的自动检索。
    versionRef.current++;
    setState(current => ({
      key: targetKey,
      data: { ...(current.key === targetKey ? current.data : undefined), ...data },
      loading: false,
    }));
    await window.electron.cacheLyrics(targetKey, data);
    return true;
  }, []);

  return {
    data: state.key === key ? state.data : undefined,
    isLoading: state.key === key && state.loading,
    adoptLyrics,
  };
}
