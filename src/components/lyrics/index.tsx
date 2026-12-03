import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { addToast, useDisclosure } from "@heroui/react";
import { RiDownloadLine, RiTBoxLine } from "@remixicon/react";
import clsx from "classnames";
import { debounce } from "es-toolkit";

import { getLyricsCacheKey, getLyricsExportText, lyricsSourceLabels, parseLyrics } from "@/common/utils/lyrics";
import { useCurrentLyrics } from "@/components/lyrics-provider/context";
import { usePlayList } from "@/store/play-list";
import { usePlayProgress } from "@/store/play-progress";

import IconButton from "../icon-button";
import LyricsSearchModal from "../lyrics-search-modal";
import FontSizeControl from "./font-size-control";
import OffsetControl from "./offset-control";

const activeTextBase = "text-white drop-shadow-[0_4px_24px_rgba(0,0,0,0.35)]";

const DEFAULT_FONT_SIZE = 20;

const Lyrics = ({ color, centered, showControls }: { color?: string; centered?: boolean; showControls?: boolean }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const lineRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const [centerPadding, setCenterPadding] = useState(0);
  const playId = usePlayList(s => s.playId);
  const playItem = usePlayList(s => s.list.find(item => item.id === s.playId));
  const { data, isLoading, adoptLyrics, offset, setOffset } = useCurrentLyrics();
  const lyrics = useMemo(() => parseLyrics(data?.lyrics || data?.tLyrics), [data]);
  const translatedLyrics = useMemo(() => parseLyrics(data?.tLyrics), [data]);
  const [isSaving, setIsSaving] = useState(false);
  const [fontSize, setFontSize] = useState(DEFAULT_FONT_SIZE);
  const { currentTime } = usePlayProgress();
  const currentMs = currentTime * 1000 + offset;

  const {
    isOpen: isSearchOpen,
    onOpen: onOpenSearch,
    onClose: onCloseSearch,
    onOpenChange: setIsSearchOpen,
  } = useDisclosure();

  useEffect(() => {
    setFontSize(data?.fontSize ?? DEFAULT_FONT_SIZE);
  }, [data, playId]);

  const persistLyricsPreferences = useMemo(
    () =>
      debounce(async (key: string, nextOffset: number, nextFontSize: number) => {
        try {
          await window.electron.cacheLyrics(key, { offset: nextOffset, fontSize: nextFontSize });
        } catch {
          addToast({ title: "歌词设置保存失败", color: "danger" });
        }
      }, 500),
    [],
  );

  useEffect(() => () => persistLyricsPreferences.cancel(), [persistLyricsPreferences]);

  const handleFontSizeChange = (next: number) => {
    setFontSize(next);
    const key = getLyricsCacheKey(playItem);
    if (key) persistLyricsPreferences(key, offset, next);
  };
  const handleOffsetChange = (next: number) => {
    setOffset(next);
    const key = getLyricsCacheKey(playItem);
    if (key) persistLyricsPreferences(key, next, fontSize);
  };

  const handleSaveLyrics = async () => {
    if (!data || !lyrics.length || !playItem) return;
    setIsSaving(true);
    try {
      const savedPath = await window.electron.saveLyricsFile({
        title: playItem.pageTitle || playItem.title,
        ...getLyricsExportText({ ...data, offset }),
      });
      if (savedPath) addToast({ title: "歌词已保存到本地", color: "success" });
    } catch {
      addToast({ title: "歌词保存失败", color: "danger" });
    } finally {
      setIsSaving(false);
    }
  };

  const translationMap = useMemo(() => {
    if (!translatedLyrics?.length) return new Map<number, string>();
    const map = new Map<number, string>();
    translatedLyrics.forEach(item => {
      map.set(item.time, item.text);
    });
    return map;
  }, [translatedLyrics]);

  const activeIndex = useMemo(() => {
    if (!lyrics.length || lyrics[0].time < 0) return -1;
    for (let i = lyrics.length - 1; i >= 0; i -= 1) {
      if (currentMs >= lyrics[i].time) return i;
    }
    return 0;
  }, [currentMs, lyrics]);

  const updateCenterPadding = useCallback(() => {
    if (activeIndex < 0) {
      setCenterPadding(0);
      return;
    }

    const measure = () => {
      const containerHeight = containerRef.current?.clientHeight ?? 0;
      const lineHeight = lineRefs.current[activeIndex]?.clientHeight ?? 0;
      if (containerHeight > 0 && lineHeight > 0) {
        const padding = Math.max(0, containerHeight / 2 - lineHeight / 2);
        setCenterPadding(padding);
        return true;
      }
      return false;
    };

    if (!measure()) {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
      }
      rafIdRef.current = requestAnimationFrame(() => {
        rafIdRef.current = null;
        void measure();
      });
    }
  }, [activeIndex]);

  const handleLyricsAdopted = useCallback(
    async (key: string, nextData: MusicLyrics) => {
      const adopted = await adoptLyrics(key, nextData);
      if (adopted) onCloseSearch();
      return adopted;
    },
    [adoptLyrics, onCloseSearch],
  );

  useEffect(() => {
    updateCenterPadding();
  }, [updateCenterPadding, fontSize, lyrics.length]);

  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [activeIndex]);

  useEffect(() => {
    const handleResize = () => updateCenterPadding();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [updateCenterPadding]);

  useEffect(() => {
    const wrapper = containerRef.current;

    if (activeIndex < 0) return;

    const el = lineRefs.current[activeIndex];
    if (el && wrapper) {
      const top = el.offsetTop - wrapper.clientHeight / 2 + el.clientHeight / 2;
      wrapper.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    }
  }, [activeIndex, centerPadding]);

  const renderLine = (line: LyricLine, index: number) => {
    const isActive = index === activeIndex;
    const translation = line.time >= 0 && data?.lyrics ? translationMap.get(line.time) : undefined;
    const activeWeight = isActive ? "font-extrabold" : "font-normal";
    const activeShadow = isActive ? activeTextBase : "";

    return (
      <div
        key={`${line.time}-${index}`}
        ref={node => {
          lineRefs.current[index] = node;
        }}
        className={clsx(
          "w-full transform-none py-2 transition-all duration-300 ease-out",
          centered ? "text-center" : "text-left",
          isActive ? "opacity-100" : "opacity-60",
        )}
        style={{ fontSize: isActive ? fontSize * 1.5 : fontSize, transform: "none" }}
      >
        <div
          className={clsx("leading-snug break-words whitespace-pre-wrap", activeWeight, activeShadow)}
          style={{ color: color || undefined }}
        >
          {line.text}
        </div>
        {translation ? (
          <div className="mt-1 text-sm break-words whitespace-pre-wrap text-white/80">{translation}</div>
        ) : null}
      </div>
    );
  };

  return (
    <>
      <div className="group/lyrics relative flex h-full w-full items-center justify-center overflow-hidden">
        <div
          ref={containerRef}
          className="no-scrollbar relative h-full w-full max-w-4xl overflow-y-auto"
          style={{
            WebkitMaskImage:
              "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.15) 6%, rgba(0,0,0,0.5) 12%, black 24%, black 76%, rgba(0,0,0,0.5) 88%, rgba(0,0,0,0.15) 94%, transparent 100%)",
            maskImage:
              "linear-gradient(to bottom, transparent 0%, rgba(0,0,0,0.15) 6%, rgba(0,0,0,0.5) 12%, black 24%, black 76%, rgba(0,0,0,0.5) 88%, rgba(0,0,0,0.15) 94%, transparent 100%)",
          }}
        >
          {lyrics.length ? (
            <div
              className="space-y-2"
              style={{
                paddingTop: centerPadding,
                paddingBottom: centerPadding,
              }}
            >
              {lyrics.map((line, index) => renderLine(line, index))}
            </div>
          ) : (
            <div className="text-foreground/70 flex h-full items-center justify-center">
              {isLoading ? "歌词加载中..." : "暂无歌词"}
            </div>
          )}
        </div>

        {showControls && (
          <div className="text-foreground/80 pointer-events-none absolute right-6 bottom-6 flex flex-col items-center space-y-3 text-sm transition-opacity duration-200">
            {data?.lyrics && (
              <span className="max-w-40 truncate text-xs" title={data.title}>
                {data.source ? lyricsSourceLabels[data.source] : "已保存歌词"}
              </span>
            )}
            <div className="pointer-events-auto">
              <IconButton
                tooltip="保存歌词到本地"
                aria-label="保存歌词到本地"
                onPress={handleSaveLyrics}
                isDisabled={!lyrics.length || isSaving}
              >
                <RiDownloadLine size={16} />
              </IconButton>
            </div>
            <div className="pointer-events-auto">
              <FontSizeControl value={fontSize} onChange={handleFontSizeChange} onOpenChange={() => {}} />
            </div>
            <div className="pointer-events-auto">
              <OffsetControl value={offset} onChange={handleOffsetChange} onOpenChange={() => {}} />
            </div>
            <div className="pointer-events-auto">
              <IconButton
                type="button"
                onPress={onOpenSearch}
                tooltip="搜索 / 切换歌词来源"
                aria-label="搜索 / 切换歌词来源"
                className="bg-foreground/20 text-foreground hover:bg-foreground/30 min-w-0 rounded-full text-xs font-semibold"
              >
                <RiTBoxLine size={16} />
              </IconButton>
            </div>
          </div>
        )}
      </div>
      <LyricsSearchModal
        key={playId}
        currentSource={data?.source}
        isOpen={isSearchOpen}
        onOpenChange={setIsSearchOpen}
        onLyricsAdopted={handleLyricsAdopted}
      />
    </>
  );
};

export default Lyrics;
