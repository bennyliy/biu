/* eslint-disable @eslint-react/hooks-extra/no-unnecessary-use-prefix -- The context is mocked to isolate settings interactions. */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

import { afterEach, beforeEach, expect, test, vi } from "vitest";

import DesktopLyricsSettings from "@/pages/settings/desktop-lyrics-settings";
import { useModalStore } from "@/store/modal";

const model = vi.hoisted(() => ({
  desktop: {
    visible: true,
    locked: false,
    fontSize: 32,
    width: 880,
    height: 180,
    opacity: 1,
    color: "#ffe275",
  },
}));
vi.mock("@/components/lyrics-provider/context", () => ({ useCurrentLyrics: () => ({ desktop: model.desktop }) }));
vi.mock("@heroui/react", () => ({
  addToast: vi.fn(),
  Switch: ({ isSelected, onValueChange, isDisabled, "aria-label": label }: any) => (
    <input
      type="checkbox"
      aria-label={label}
      checked={isSelected}
      disabled={isDisabled}
      onChange={event => onValueChange(event.currentTarget.checked)}
    />
  ),
  Slider: ({ value, onChange, minValue, maxValue, step, "aria-label": label }: any) => (
    <input
      type="range"
      aria-label={label}
      value={value}
      min={minValue}
      max={maxValue}
      step={step}
      onChange={event => onChange(Number(event.currentTarget.value))}
    />
  ),
  Input: ({ value, onValueChange, type, isDisabled, "aria-label": label }: any) => (
    <input
      type={type}
      aria-label={label}
      value={value}
      disabled={isDisabled}
      onChange={event => onValueChange(event.currentTarget.value)}
    />
  ),
  Button: ({ children, onPress, isDisabled }: any) => (
    <button type="button" disabled={isDisabled} onClick={onPress}>
      {children}
    </button>
  ),
}));
const api = {
  setDesktopLyricsVisible: vi.fn<ElectronAPI["setDesktopLyricsVisible"]>(),
  setDesktopLyricsLocked: vi.fn<ElectronAPI["setDesktopLyricsLocked"]>(),
  setDesktopLyricsFontSize: vi.fn<ElectronAPI["setDesktopLyricsFontSize"]>(),
  setDesktopLyricsSize: vi.fn<ElectronAPI["setDesktopLyricsSize"]>(),
  setDesktopLyricsAppearance: vi.fn<ElectronAPI["setDesktopLyricsAppearance"]>(),
};
let element: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  model.desktop = { visible: true, locked: false, fontSize: 32, width: 880, height: 180, opacity: 1, color: "#ffe275" };
  window.electron = api as unknown as ElectronAPI;
  Object.values(api).forEach(method => method.mockResolvedValue(model.desktop));
  element = document.createElement("div");
  root = createRoot(element);
});
afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  vi.unstubAllGlobals();
});
const render = async () => {
  await act(async () => {
    root.render(<DesktopLyricsSettings />);
  });
};
const input = (label: string) => element.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
const change = async (label: string, value: string) => {
  const control = input(label);
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(control, value);
  await act(async () => {
    control.dispatchEvent(new Event("input", { bubbles: true }));
    control.dispatchEvent(new Event("change", { bubbles: true }));
  });
};

test("settings are visible without hovering over or opening the desktop window", async () => {
  model.desktop.visible = false;
  await render();
  expect(element.textContent).toContain("桌面歌词设置");
  for (const label of [
    "显示桌面歌词",
    "桌面歌词字号",
    "桌面歌词透明度",
    "桌面歌词颜色",
    "桌面歌词窗口宽度",
    "桌面歌词窗口高度",
  ]) {
    expect(input(label)).not.toBeNull();
  }
  await act(async () => {
    input("显示桌面歌词").click();
  });
  expect(api.setDesktopLyricsVisible).toHaveBeenCalledWith(true);
});

test("opening desktop lyric settings reveals the page instead of leaving the player overlay on top", async () => {
  useModalStore.getState().openFullScreenPlayer();
  useModalStore.getState().openPlayListDrawer();
  await render();
  expect(useModalStore.getState().isFullScreenPlayerOpen).toBe(false);
  expect(useModalStore.getState().isPlayListDrawerOpen).toBe(false);
});

test("font size, opacity and color settings call the validated desktop APIs", async () => {
  await render();
  await change("桌面歌词字号", "40");
  expect(api.setDesktopLyricsFontSize).toHaveBeenCalledWith(40);
  await change("桌面歌词透明度", "25");
  expect(api.setDesktopLyricsAppearance).toHaveBeenLastCalledWith({ opacity: 0.75 });
  await change("桌面歌词颜色", "#ff0000");
  expect(api.setDesktopLyricsAppearance).toHaveBeenLastCalledWith({ color: "#ff0000" });
});

test("window dimensions can be edited and applied directly", async () => {
  await render();
  await change("桌面歌词窗口宽度", "1024");
  await change("桌面歌词窗口高度", "240");
  await act(async () => {
    element.querySelector<HTMLButtonElement>("button")!.click();
  });
  expect(api.setDesktopLyricsSize).toHaveBeenCalledWith(1024, 240);
});

test("a locked desktop window can be unlocked from settings without touching the overlay", async () => {
  model.desktop.locked = true;
  await render();
  expect(input("桌面歌词窗口宽度").disabled).toBe(true);
  expect(element.querySelector<HTMLButtonElement>("button")!.disabled).toBe(true);
  await act(async () => {
    input("锁定桌面歌词").click();
  });
  expect(api.setDesktopLyricsLocked).toHaveBeenCalledWith(false);
});
