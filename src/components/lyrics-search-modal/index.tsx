import { useCallback, useEffect, useState } from "react";

import { addToast, Button, Input, Modal, ModalBody, ModalContent, ModalHeader, Tab, Tabs } from "@heroui/react";

import { getLyricsCacheKey, lyricsSourceLabels } from "@/common/utils/lyrics";
import { usePlayList } from "@/store/play-list";

import type { AdoptLyricsHandler } from "./netease-tab";

import LrclibTab from "./lrclib-tab";
import NeteaseTab from "./netease-tab";

interface Props {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  currentSource?: LyricsSource;
  onLyricsAdopted: (key: string, data: MusicLyrics) => Promise<boolean>;
}

const LyricsSearchModal = ({ isOpen, onOpenChange, currentSource, onLyricsAdopted }: Props) => {
  const playItem = usePlayList(state => state.list.find(item => item.id === state.playId));
  const key = getLyricsCacheKey(playItem);
  const title = playItem?.pageTitle || playItem?.title || "";
  const [keyword, setKeyword] = useState("");
  const [query, setQuery] = useState("");
  const [searchVersion, setSearchVersion] = useState(0);
  const [activeTab, setActiveTab] = useState<"netease" | "lrclib">("netease");
  const [neteaseSongs, setNeteaseSongs] = useState<NeteaseSong[]>([]);
  const [lrclibSongs, setLrclibSongs] = useState<SearchSongByLrclibResponse[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setKeyword(title);
    setQuery(title);
    setNeteaseSongs([]);
    setLrclibSongs([]);
  }, [isOpen, key, title]);

  useEffect(() => {
    if (!isOpen || !query.trim()) return;
    let canceled = false;
    setLoading(true);
    setNeteaseSongs([]);
    setLrclibSongs([]);
    const search = async () => {
      try {
        if (activeTab === "netease") {
          const res = await window.electron.searchNeteaseSongs({ s: query.trim(), type: 1, limit: 20, offset: 0 });
          if (!canceled) setNeteaseSongs(res?.result?.songs ?? []);
        } else {
          const res = await window.electron.searchLrclibLyrics({ q: query.trim() });
          if (!canceled) setLrclibSongs(res ?? []);
        }
      } catch {
        if (!canceled) addToast({ title: `${lyricsSourceLabels[activeTab]}搜索失败`, color: "danger" });
      } finally {
        if (!canceled) setLoading(false);
      }
    };
    void search();
    return () => {
      canceled = true;
    };
  }, [isOpen, key, activeTab, query, searchVersion]);

  const handleAdoptLyrics = useCallback<AdoptLyricsHandler>(
    async (lyrics, tLyrics, metadata) => {
      if (!lyrics?.trim() || !key) return false;
      if (getLyricsCacheKey(usePlayList.getState().getPlayItem()) !== key) {
        addToast({ title: "歌曲已切换，请重新选择歌词", color: "warning" });
        return false;
      }
      try {
        return await onLyricsAdopted(key, { lyrics, tLyrics, ...metadata, source: activeTab });
      } catch {
        addToast({ title: "歌词缓存失败，请重试", color: "danger" });
        return false;
      }
    },
    [key, activeTab, onLyricsAdopted],
  );

  const submit = () => {
    if (!keyword.trim()) return;
    setQuery(keyword.trim());
    setSearchVersion(value => value + 1);
  };

  return (
    <Modal isOpen={isOpen} onOpenChange={onOpenChange} scrollBehavior="inside" size="4xl" disableAnimation>
      <ModalContent>
        <ModalHeader className="flex flex-col gap-1">
          <span>搜索 / 切换歌词来源</span>
          <span className="text-default-500 text-sm font-normal">
            {currentSource ? `当前来源：${lyricsSourceLabels[currentSource]}。` : ""}
            选择结果预览并采用，所选歌词会自动保留。
          </span>
        </ModalHeader>
        <ModalBody className="pb-6">
          <div className="flex gap-2">
            <Input
              value={keyword}
              onValueChange={setKeyword}
              aria-label="歌曲或歌手名称"
              placeholder="请输入歌曲或歌手名称"
              onKeyDown={event => {
                if (event.key === "Enter") submit();
              }}
            />
            <Button color="primary" onPress={submit} isDisabled={!keyword.trim()}>
              搜索
            </Button>
          </div>
          <Tabs
            selectedKey={activeTab}
            onSelectionChange={tab => setActiveTab(tab as "netease" | "lrclib")}
            classNames={{ panel: "py-0" }}
            aria-label="歌词来源"
          >
            <Tab key="netease" title="网易云" />
            <Tab key="lrclib" title="LrcLib" />
          </Tabs>
          {activeTab === "netease" ? (
            <NeteaseTab
              key={`${key}-${query}-${searchVersion}`}
              songs={neteaseSongs}
              loading={loading}
              onAdoptLyrics={handleAdoptLyrics}
            />
          ) : (
            <LrclibTab
              key={`${key}-${query}-${searchVersion}`}
              songs={lrclibSongs}
              loading={loading}
              onAdoptLyrics={handleAdoptLyrics}
            />
          )}
        </ModalBody>
      </ModalContent>
    </Modal>
  );
};

export default LyricsSearchModal;
