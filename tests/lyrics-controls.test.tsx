/* eslint-disable @eslint-react/hooks-extra/no-unnecessary-use-prefix -- Hook mocks isolate the component under test. */
import { act } from "react";
import { createRoot } from "react-dom/client";

import { beforeEach, expect, test, vi } from "vitest";

import Lyrics from "@/components/lyrics";

const controls = vi.hoisted(() => ({ setOffset: vi.fn(), cacheLyrics: vi.fn() }));

vi.mock("@heroui/react", () => ({
  addToast: vi.fn(),
  useDisclosure: () => ({ isOpen: false, onOpen: vi.fn(), onClose: vi.fn(), onOpenChange: vi.fn() }),
}));
vi.mock("@/components/lyrics-provider/context", () => ({
  useCurrentLyrics: () => ({
    data: undefined,
    isLoading: false,
    adoptLyrics: vi.fn(),
    offset: 0,
    setOffset: controls.setOffset,
  }),
}));
vi.mock("@/store/play-list", () => ({
  usePlayList: (selector: (state: any) => unknown) =>
    selector({ playId: "a", list: [{ id: "a", source: "local", type: "audio", title: "Song" }] }),
}));
vi.mock("@/store/play-progress", () => ({ usePlayProgress: () => ({ currentTime: 0 }) }));
vi.mock("@/components/lyrics-search-modal", () => ({ default: () => null }));
vi.mock("@/components/icon-button", () => ({
  default: ({ children, "aria-label": label }: any) => (
    <button type="button" aria-label={label}>
      {children}
    </button>
  ),
}));

vi.mock("@/components/lyrics/font-size-control", () => ({
  default: ({ value, onChange }: any) => (
    <button type="button" aria-label="调整字体大小" onClick={() => onChange(24)}>
      {value}
    </button>
  ),
}));
vi.mock("@/components/lyrics/offset-control", () => ({
  default: ({ onChange }: any) => <button type="button" aria-label="调整歌词偏移" onClick={() => onChange(1000)} />,
}));
beforeEach(() => {
  controls.cacheLyrics.mockResolvedValue(undefined);
  window.electron = { cacheLyrics: controls.cacheLyrics } as unknown as ElectronAPI;
});

test("player lyrics retain font size and offset controls alongside search and save", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const element = document.createElement("div");
  const root = createRoot(element);
  try {
    await act(async () => {
      root.render(<Lyrics showControls />);
    });
    const buttons = Array.from(element.querySelectorAll("button")).map(button => button.getAttribute("aria-label"));
    expect(buttons).toEqual(["保存歌词到本地", "调整字体大小", "调整歌词偏移", "搜索 / 切换歌词来源"]);
  } finally {
    await act(async () => {
      root.unmount();
    });
    vi.unstubAllGlobals();
  }
});

test("restored lyric controls update the display offset and save preferences for local songs", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  const element = document.createElement("div");
  const root = createRoot(element);
  try {
    await act(async () => {
      root.render(<Lyrics showControls />);
    });
    await act(async () => {
      element.querySelector<HTMLButtonElement>('button[aria-label="调整字体大小"]')!.click();
    });
    await act(async () => {
      element.querySelector<HTMLButtonElement>('button[aria-label="调整歌词偏移"]')!.click();
    });
    expect(controls.setOffset).toHaveBeenCalledWith(1000);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(controls.cacheLyrics).toHaveBeenCalledWith("local-a", { offset: 1000, fontSize: 24 });
  } finally {
    await act(async () => {
      root.unmount();
    });
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
