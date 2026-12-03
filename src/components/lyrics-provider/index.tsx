import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";

import { addToast } from "@heroui/react";

import { useLyrics } from "@/common/hooks/use-lyrics";
import { getDesktopLyricsFrame, parseDesktopLyrics } from "@/common/utils/desktop-lyrics";
import { usePlayList } from "@/store/play-list";
import { usePlayProgress } from "@/store/play-progress";

import { LyricsContext } from "./context";

export default function LyricsProvider({ children }: { children: ReactNode }) {
  const item = usePlayList(s => s.list.find(entry => entry.id === s.playId));
  const isPlaying = usePlayList(s => s.isPlaying);
  const currentTime = usePlayProgress(s => s.currentTime);
  const { data, isLoading, adoptLyrics } = useLyrics(item);
  const [offsetOverride, setOffsetOverride] = useState<{ id?: string; value: number }>();
  const offset = offsetOverride?.id === item?.id ? (offsetOverride?.value ?? 0) : (data?.offset ?? 0);
  const setOffset = useCallback((value: number) => setOffsetOverride({ id: item?.id, value }), [item?.id]);
  const [desktop, setDesktop] = useState<DesktopLyricsState>({
    visible: false,
    locked: false,
    fontSize: 32,
    width: 880,
    height: 180,
    opacity: 1,
    color: "#ffe275",
  });

  useEffect(() => {
    let canceled = false;
    let received = false;
    const unsubscribe = window.electron.onDesktopLyricsState(state => {
      received = true;
      setDesktop(state);
    });
    void window.electron
      .getDesktopLyricsState()
      .then(state => {
        if (!canceled && !received) setDesktop(state);
      })
      .catch(() => {});
    return () => {
      canceled = true;
      unsubscribe();
    };
  }, []);

  const parsed = useMemo(() => parseDesktopLyrics(data), [data]);
  const frame = getDesktopLyricsFrame(item, { ...data, offset }, currentTime, isPlaying, isLoading, parsed);
  useEffect(() => {
    if (desktop.visible) window.electron.updateDesktopLyrics(frame);
    // 仅在显示内容变化时同步，不将整份歌词或播放数据传给浮窗。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desktop.visible, frame.trackId, frame.title, frame.text, frame.translation, frame.isPlaying, frame.loading]);

  const toggleDesktop = useCallback(async () => {
    try {
      await window.electron.setDesktopLyricsVisible(!desktop.visible);
    } catch {
      addToast({ title: "桌面歌词切换失败", color: "danger" });
    }
  }, [desktop.visible]);
  const toggleDesktopLock = useCallback(async () => {
    try {
      await window.electron.setDesktopLyricsLocked(!desktop.locked);
    } catch {
      addToast({ title: "桌面歌词锁定失败", color: "danger" });
    }
  }, [desktop.locked]);

  const value = useMemo(
    () => ({ data, isLoading, adoptLyrics, offset, setOffset, desktop, toggleDesktop, toggleDesktopLock }),
    [data, isLoading, adoptLyrics, offset, setOffset, desktop, toggleDesktop, toggleDesktopLock],
  );
  return <LyricsContext value={value}>{children}</LyricsContext>;
}
