import { useNavigate } from "react-router";

import { RiLockUnlockLine, RiSettings3Line, RiTBoxLine } from "@remixicon/react";

import IconButton from "@/components/icon-button";
import { useCurrentLyrics } from "@/components/lyrics-provider/context";
import MusicDownloadButton from "@/components/music-download-button";
import MusicPlayMode from "@/components/music-play-mode";
import MusicRate from "@/components/music-rate";
import MusicVolume from "@/components/music-volume";
import OpenPlaylistDrawerButton from "@/components/open-playlist-drawer-button";
import { usePlayList } from "@/store/play-list";

const RightControl = () => {
  const navigate = useNavigate();
  const playId = usePlayList(s => s.playId);
  const getPlayItem = usePlayList(s => s.getPlayItem);
  const { desktop, toggleDesktop, toggleDesktopLock } = useCurrentLyrics();

  return (
    <div className="flex h-full items-center justify-end space-x-2">
      <IconButton
        tooltip={desktop.visible ? "关闭桌面歌词" : "打开桌面歌词"}
        aria-label={desktop.visible ? "关闭桌面歌词" : "打开桌面歌词"}
        color={desktop.visible ? "primary" : "default"}
        onPress={toggleDesktop}
      >
        <RiTBoxLine size={18} />
      </IconButton>
      <IconButton
        tooltip="桌面歌词设置"
        aria-label="桌面歌词设置"
        onPress={() => navigate("/settings?tab=desktop-lyrics")}
      >
        <RiSettings3Line size={18} />
      </IconButton>
      {desktop.visible && desktop.locked && (
        <IconButton tooltip="解锁桌面歌词" aria-label="解锁桌面歌词" onPress={toggleDesktopLock}>
          <RiLockUnlockLine size={18} />
        </IconButton>
      )}
      <MusicPlayMode />
      {Boolean(playId) && getPlayItem()?.source !== "local" && <MusicDownloadButton />}
      <OpenPlaylistDrawerButton />
      <MusicVolume />
      <MusicRate />
    </div>
  );
};

export default RightControl;
