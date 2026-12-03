/* eslint-disable @eslint-react/hooks-extra/no-unnecessary-use-prefix -- Hook mocks isolate the component under test. */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

import { afterEach, beforeEach, expect, test, vi } from "vitest";

import LyricsProvider from "@/components/lyrics-provider";
import { useCurrentLyrics } from "@/components/lyrics-provider/context";

const live = vi.hoisted(() => ({
  item: { id: "a", source: "local", type: "audio", title: "Local song" },
  time: 1,
}));
vi.mock("@/store/play-list", () => {
  const getState = () => ({ list: [live.item], playId: live.item.id, isPlaying: true, getPlayItem: () => live.item });
  const hook = (selector: (state: ReturnType<typeof getState>) => unknown) => selector(getState());
  hook.getState = getState;
  return { usePlayList: hook };
});
vi.mock("@/store/play-progress", () => ({
  usePlayProgress: (selector: (state: { currentTime: number }) => unknown) => selector({ currentTime: live.time }),
}));
vi.mock("@/components/lyrics/get-lyrics", () => ({ getLyricsByBili: vi.fn() }));
vi.mock("@heroui/react", () => ({ addToast: vi.fn() }));

const api = {
  getCachedLyrics: vi.fn<ElectronAPI["getCachedLyrics"]>(),
  cacheLyrics: vi.fn<ElectronAPI["cacheLyrics"]>(),
  getDesktopLyricsState: vi.fn<ElectronAPI["getDesktopLyricsState"]>(),
  onDesktopLyricsState: vi.fn<ElectronAPI["onDesktopLyricsState"]>(),
  setDesktopLyricsVisible: vi.fn<ElectronAPI["setDesktopLyricsVisible"]>(),
  setDesktopLyricsLocked: vi.fn<ElectronAPI["setDesktopLyricsLocked"]>(),
  updateDesktopLyrics: vi.fn(),
};
let root: Root;
let value: ReturnType<typeof useCurrentLyrics>;
let stateListener: (state: DesktopLyricsState) => void;
function Probe() {
  value = useCurrentLyrics();
  return null;
}
const render = async () => {
  await act(async () => {
    root.render(
      <LyricsProvider>
        <Probe />
      </LyricsProvider>,
    );
  });
};

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  live.item.id = "a";
  live.time = 1;
  window.electron = api as unknown as ElectronAPI;
  api.getCachedLyrics.mockResolvedValue({ lyrics: "[00:01]first\n[00:02]second", source: "netease" });
  api.cacheLyrics.mockResolvedValue(undefined);
  api.getDesktopLyricsState.mockResolvedValue({
    visible: true,
    locked: false,
    fontSize: 32,
    width: 880,
    height: 180,
    opacity: 1,
    color: "#ffe275",
  });
  api.onDesktopLyricsState.mockImplementation(listener => {
    stateListener = listener;
    return () => {};
  });
  api.setDesktopLyricsVisible.mockImplementation(async visible => {
    const state = { visible, locked: false, fontSize: 32, width: 880, height: 180, opacity: 1, color: "#ffe275" };
    stateListener(state);
    return state;
  });
  root = createRoot(document.createElement("div"));
});
afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  vi.unstubAllGlobals();
});

test("one loader supplies both views and synchronizes playback time and manual selection", async () => {
  await render();
  expect(api.getCachedLyrics).toHaveBeenCalledTimes(1);
  expect(api.updateDesktopLyrics).toHaveBeenLastCalledWith(expect.objectContaining({ text: "first" }));
  live.time = 2;
  await render();
  expect(api.getCachedLyrics).toHaveBeenCalledTimes(1);
  expect(api.updateDesktopLyrics).toHaveBeenLastCalledWith(expect.objectContaining({ text: "second" }));
  await act(async () => {
    await value.adoptLyrics("local-a", { lyrics: "[00:01]manually chosen", source: "lrclib" });
  });
  expect(value.data?.source).toBe("lrclib");
  expect(api.updateDesktopLyrics).toHaveBeenLastCalledWith(expect.objectContaining({ text: "manually chosen" }));
});

test("cached time offsets are respected by both lyric views", async () => {
  api.getCachedLyrics.mockResolvedValue({ lyrics: "[00:01]first\n[00:02]second", offset: 1000 });
  await render();
  expect(value.offset).toBe(1000);
  expect(api.updateDesktopLyrics).toHaveBeenLastCalledWith(expect.objectContaining({ text: "second" }));
});

test("closing stops synchronization and reopening sends the latest line", async () => {
  await render();
  await act(async () => {
    await value.toggleDesktop();
  });
  expect(value.desktop.visible).toBe(false);
  const count = api.updateDesktopLyrics.mock.calls.length;
  live.time = 2;
  await render();
  expect(api.updateDesktopLyrics).toHaveBeenCalledTimes(count);
  await act(async () => {
    await value.toggleDesktop();
  });
  expect(api.updateDesktopLyrics).toHaveBeenLastCalledWith(expect.objectContaining({ text: "second" }));
});

test("restored player time-offset controls immediately synchronize desktop lyrics", async () => {
  await render();
  await act(async () => {
    value.setOffset(1000);
  });
  expect(value.offset).toBe(1000);
  expect(api.updateDesktopLyrics).toHaveBeenLastCalledWith(expect.objectContaining({ text: "second" }));
});
