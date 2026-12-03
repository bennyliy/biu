interface SearchSongByNeteaseParams {
  s: string;
  type: number;
  limit: number;
  offset: number;
}

interface SearchSongByNeteaseResponse {
  result?: {
    songs?: NeteaseSong[];
    hasMore?: boolean;
    songCount?: number;
  };
  code?: number;
  trp?: {
    rules?: string[];
  };
}

interface NeteaseSong {
  id?: number;
  name?: string;
  alias?: string[];
  artists?: NeteaseArtist[];
  album?: NeteaseAlbum;
  duration?: number;
  fee?: number;
  rtype?: number;
  ftype?: number;
  copyrightId?: number;
  transNames?: string[];
  mvid?: number;
  mark?: number;
  status?: number;
}

interface NeteaseAlbum {
  id?: number;
  name?: string;
  publishTime?: number;
  size?: number;
  picId?: number;
  artist?: NeteaseArtist;
  copyrightId?: number;
  alia?: string[];
  mark?: number;
  status?: number;
  transNames?: string[];
}

interface NeteaseArtist {
  id?: number;
  name?: string;
  alias?: string[];
  img1v1Url?: string;
  picId?: number;
  musicSize?: number;
  albumSize?: number;
  img1v1?: number;
}

interface GetLyricsByNeteaseParams {
  id: number;
}

interface GetLyricsByNeteaseResponse {
  sgc?: boolean;
  sfy?: boolean;
  qfy?: boolean;
  transUser?: NeteaseUser;
  lyricUser?: NeteaseUser;
  /** 歌词原文 */
  lrc?: NeteaseKlyric;
  klyric?: NeteaseKlyric;
  /** 翻译歌词 */
  tlyric?: NeteaseKlyric;
  /** 歌词发音，一些日语等歌曲会有 */
  romalrc?: NeteaseKlyric;
  code?: number;
}

interface NeteaseKlyric {
  version?: number;
  lyric?: string;
}

interface NeteaseUser {
  id?: number;
  status?: number;
  demand?: number;
  userid?: number;
  nickname?: string;
  uptime?: number;
}

interface SearchSongByLrclibParams {
  q: string;
  track_name?: string;
  artist_name?: string;
  album_name?: string;
}

interface SearchSongByLrclibResponse {
  id?: number;
  name?: string;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  /** 歌词文本 */
  plainLyrics?: null | string;
  /** 歌词时间同步文本 */
  syncedLyrics?: null | string;
}

interface LyricsPreference {
  fontSize: number;
  offsetMs: number;
  showTranslation: boolean;
}

interface LyricLine {
  time: number;
  text: string;
}

type LyricsSource = "netease" | "lrclib" | "bilibili";

interface MusicLyrics {
  source?: LyricsSource;
  sourceId?: number;
  title?: string;
  fontSize?: number;
  offset?: number;
  lyrics?: string;
  tLyrics?: string;
}

interface SaveLyricsFileParams {
  title: string;
  content: string;
  timed: boolean;
}

interface DesktopLyricsFrame {
  trackId?: string;
  title: string;
  text: string;
  translation: string;
  isPlaying: boolean;
  loading: boolean;
}

interface DesktopLyricsState {
  visible: boolean;
  locked: boolean;
  fontSize: number;
  width: number;
  height: number;
  opacity: number;
  color: string;
}

interface DesktopLyricsAppearance {
  opacity?: number;
  color?: string;
}

interface DesktopLyricsAPI {
  getSnapshot: () => Promise<{ state: DesktopLyricsState; frame: DesktopLyricsFrame; hovered: boolean }>;
  onFrame: (callback: (frame: DesktopLyricsFrame) => void) => VoidFunction;
  onState: (callback: (state: DesktopLyricsState) => void) => VoidFunction;
  onHover: (callback: (hovered: boolean) => void) => VoidFunction;
  close: () => Promise<DesktopLyricsState>;
  setLocked: (locked: boolean) => Promise<DesktopLyricsState>;
  setFontSize: (size: number) => Promise<DesktopLyricsState>;
  setSize: (width: number, height: number) => Promise<DesktopLyricsState>;
  setAppearance: (appearance: DesktopLyricsAppearance) => Promise<DesktopLyricsState>;
}
