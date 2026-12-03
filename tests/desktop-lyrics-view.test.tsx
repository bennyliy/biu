import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

import { afterEach, beforeEach, expect, test, vi } from "vitest";

import DesktopLyrics from "@/pages/desktop-lyrics";

import "../electron/desktop-lyrics-preload";

const ipc = vi.hoisted(() => ({
  exposed: {} as Record<string, any>,
  invoke: vi.fn(),
  on: vi.fn(),
  removeListener: vi.fn(),
}));
vi.mock("electron", () => ({
  contextBridge: {
    exposeInMainWorld: (name: string, api: unknown) => {
      ipc.exposed[name] = api;
    },
  },
  ipcRenderer: { invoke: ipc.invoke, on: ipc.on, removeListener: ipc.removeListener },
}));
let root: Root;
let element: HTMLDivElement;
let onFrame: (frame: DesktopLyricsFrame) => void;
let onHover: (hovered: boolean) => void;
let onState: (state: DesktopLyricsState) => void;
const initialFrame: DesktopLyricsFrame = {
  title: "Song",
  text: "first",
  translation: "第一句",
  isPlaying: true,
  loading: false,
};
const initialState: DesktopLyricsState = {
  visible: true,
  locked: false,
  fontSize: 32,
  width: 880,
  height: 180,
  opacity: 1,
  color: "#ffe275",
};
const stopFrame = vi.fn();
const stopState = vi.fn();
const stopHover = vi.fn();
const api = {
  getSnapshot: vi.fn<DesktopLyricsAPI["getSnapshot"]>(),
  onFrame: vi.fn(callback => {
    onFrame = callback;
    return stopFrame;
  }),
  onState: vi.fn(callback => {
    onState = callback;
    return stopState;
  }),
  onHover: vi.fn(callback => {
    onHover = callback;
    return stopHover;
  }),
  close: vi.fn<DesktopLyricsAPI["close"]>(),
  setLocked: vi.fn<DesktopLyricsAPI["setLocked"]>(),
  setFontSize: vi.fn<DesktopLyricsAPI["setFontSize"]>(),
  setSize: vi.fn<DesktopLyricsAPI["setSize"]>(),
  setAppearance: vi.fn<DesktopLyricsAPI["setAppearance"]>(),
};
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  window.desktopLyrics = api;
  api.getSnapshot.mockResolvedValue({ state: initialState, frame: initialFrame, hovered: false });
  api.close.mockResolvedValue({ ...initialState, visible: false });
  api.setLocked.mockResolvedValue({ ...initialState, locked: true });
  api.setFontSize.mockResolvedValue({ ...initialState, fontSize: 34 });
  api.setSize.mockResolvedValue(initialState);
  api.setAppearance.mockResolvedValue(initialState);
  element = document.createElement("div");
  document.body.appendChild(element);
  root = createRoot(element);
});
afterEach(async () => {
  await act(async () => {
    root.unmount();
  });
  element.remove();
  vi.unstubAllGlobals();
});
const render = async () => {
  await act(async () => {
    root.render(<DesktopLyrics />);
  });
};
const click = async (label: string) => {
  const button = element.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
  expect(button).not.toBeNull();
  await act(async () => {
    button.click();
  });
};

test("shows the current line and translation as text, then follows updates", async () => {
  await render();
  expect(element.textContent).toContain("第一句");
  await act(async () => {
    onFrame({ ...initialFrame, text: '<img src=x onerror="alert(1)">', translation: "新翻译" });
  });
  expect(element.querySelector("img")).toBeNull();
  expect(element.textContent).toContain('<img src=x onerror="alert(1)">');
  expect(element.textContent).toContain("新翻译");
});

test("exposes font size, lock and close controls; hides controls when locked", async () => {
  await render();
  await click("放大字号");
  expect(api.setFontSize).toHaveBeenCalledWith(34);
  await click("缩小字号");
  expect(api.setFontSize).toHaveBeenCalledWith(30);
  await click("锁定桌面歌词");
  expect(api.setLocked).toHaveBeenCalledWith(true);
  await act(async () => {
    onState({ ...initialState, locked: true });
  });
  expect(element.querySelector("button")).toBeNull();
  await act(async () => {
    onState(initialState);
  });
  await click("关闭桌面歌词");
  expect(api.close).toHaveBeenCalled();
});

test("a delayed initial snapshot cannot replace a newer line", async () => {
  let resolve!: (value: Awaited<ReturnType<DesktopLyricsAPI["getSnapshot"]>>) => void;
  api.getSnapshot.mockReturnValue(
    new Promise(done => {
      resolve = done;
    }),
  );
  await render();
  await act(async () => {
    onFrame({ ...initialFrame, text: "latest" });
  });
  await act(async () => {
    resolve({ state: initialState, frame: initialFrame, hovered: false });
  });
  expect(element.querySelector(".desktop-lyrics-original")?.textContent).toBe("latest");
});

test("unsubscribes on close and the dedicated preload has no cookie or filesystem APIs", async () => {
  await render();
  await act(async () => {
    root.unmount();
  });
  expect(stopFrame).toHaveBeenCalled();
  expect(stopState).toHaveBeenCalled();
  expect(stopHover).toHaveBeenCalled();
  const exposed = ipc.exposed.desktopLyrics;
  expect(Object.keys(exposed).sort()).toEqual(
    [
      "close",
      "getSnapshot",
      "onFrame",
      "onState",
      "onHover",
      "setFontSize",
      "setLocked",
      "setSize",
      "setAppearance",
    ].sort(),
  );
  expect(ipc.exposed.electron).toBeUndefined();
});

test("applies saved color and opacity to lyrics while keeping toolbar controls fully visible", async () => {
  api.getSnapshot.mockResolvedValue({
    state: { ...initialState, color: "#123456", opacity: 0.4 },
    frame: initialFrame,
    hovered: true,
  });
  await render();
  const lines = element.querySelector<HTMLElement>(".desktop-lyrics-lines")!;
  expect(lines.style.opacity).toBe("0.4");
  expect(lines.style.color).toBe("rgb(18, 52, 86)");
  expect(element.querySelector<HTMLElement>(".desktop-lyrics-toolbar")!.style.opacity).toBe("");
  expect(element.querySelector<HTMLInputElement>('input[aria-label="歌词透明度"]')!.value).toBe("60");
});

test("color and transparency controls update the corresponding appearance properties", async () => {
  await render();
  const setInput = async (label: string, value: string) => {
    const input = element.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    await act(async () => {
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
  };
  await setInput("歌词颜色", "#ff0000");
  expect(api.setAppearance).toHaveBeenLastCalledWith({ color: "#ff0000" });
  await setInput("歌词透明度", "25");
  expect(api.setAppearance).toHaveBeenLastCalledWith({ opacity: 0.75 });
});

test("the resize grip sends pointer movement as a size change", async () => {
  await render();
  let pendingFrame: FrameRequestCallback | undefined;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    pendingFrame = callback;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  const grip = element.querySelector<HTMLButtonElement>('button[aria-label="调整桌面歌词窗口大小"]')!;
  grip.setPointerCapture = vi.fn();
  grip.releasePointerCapture = vi.fn();
  grip.hasPointerCapture = () => true;
  const pointer = (type: string, screenX: number, screenY: number) => {
    const event = new MouseEvent(type, { bubbles: true, button: 0, screenX, screenY });
    Object.defineProperty(event, "pointerId", { value: 1 });
    grip.dispatchEvent(event);
  };
  await act(async () => {
    pointer("pointerdown", 100, 100);
    pointer("pointermove", 200, 150);
    pendingFrame?.(0);
    pointer("pointerup", 200, 150);
  });
  expect(api.setSize).toHaveBeenCalledWith(980, 230);
  expect(grip.releasePointerCapture).toHaveBeenCalledWith(1);
});

test("native hover reveals controls over lyrics, hides on leave, and stays hidden while locked", async () => {
  await render();
  const overlay = element.querySelector<HTMLElement>(".desktop-lyrics")!;
  expect(overlay.dataset.hovered).toBe("false");
  await act(async () => onHover(true));
  expect(overlay.dataset.hovered).toBe("true");
  await act(async () => onHover(false));
  expect(overlay.dataset.hovered).toBe("false");
  await act(async () => {
    onHover(true);
    onState({ ...initialState, locked: true });
  });
  expect(overlay.dataset.hovered).toBe("false");
  expect(element.querySelector(".desktop-lyrics-toolbar")).toBeNull();
  expect(element.textContent).not.toContain("◢");
});

test("a late snapshot cannot overwrite a newer native hover notification", async () => {
  let resolve!: (value: Awaited<ReturnType<DesktopLyricsAPI["getSnapshot"]>>) => void;
  api.getSnapshot.mockReturnValue(
    new Promise(done => {
      resolve = done;
    }),
  );
  await render();
  await act(async () => onHover(true));
  await act(async () => resolve({ state: initialState, frame: initialFrame, hovered: false }));
  expect(element.querySelector<HTMLElement>(".desktop-lyrics")!.dataset.hovered).toBe("true");
});

test.each([
  ["宽度", 980, 180],
  ["高度", 880, 230],
])("the invisible %s edge resizes only its corresponding axis", async (axis, width, height) => {
  await render();
  let pendingFrame: FrameRequestCallback | undefined;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    pendingFrame = callback;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  const edge = element.querySelector<HTMLButtonElement>(`button[aria-label="调整桌面歌词窗口${axis}"]`)!;
  expect(edge.textContent).toBe("");
  edge.setPointerCapture = vi.fn();
  edge.hasPointerCapture = () => true;
  edge.releasePointerCapture = vi.fn();
  const pointer = (type: string, screenX: number, screenY: number) => {
    const event = new MouseEvent(type, { bubbles: true, button: 0, screenX, screenY });
    Object.defineProperty(event, "pointerId", { value: 1 });
    edge.dispatchEvent(event);
  };
  await act(async () => {
    pointer("pointerdown", 100, 100);
    onHover(false);
  });
  expect(element.querySelector<HTMLElement>(".desktop-lyrics")!.dataset.hovered).toBe("true");
  await act(async () => {
    pointer("pointermove", 200, 150);
    pendingFrame?.(0);
    pointer("pointerup", 200, 150);
  });
  expect(api.setSize).toHaveBeenCalledWith(width, height);
  expect(element.querySelector<HTMLElement>(".desktop-lyrics")!.dataset.hovered).toBe("false");
});
