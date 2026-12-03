import { createContext, use } from "react";

import type { useLyrics } from "@/common/hooks/use-lyrics";

export interface LyricsContextValue extends ReturnType<typeof useLyrics> {
  offset: number;
  setOffset: (offset: number) => void;
  desktop: DesktopLyricsState;
  toggleDesktop: () => Promise<void>;
  toggleDesktopLock: () => Promise<void>;
}

export const LyricsContext = createContext<LyricsContextValue | null>(null);

export function useCurrentLyrics() {
  const value = use(LyricsContext);
  if (!value) throw new Error("歌词组件需要 LyricsProvider");
  return value;
}
