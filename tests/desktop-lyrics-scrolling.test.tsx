import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

import { afterEach, beforeEach, expect, test, vi } from "vitest";

import ScrollingLyricLine from "@/pages/desktop-lyrics/scrolling-line";

let root: Root;
let element: HTMLDivElement;
let viewportWidth: number;
let textWidth: number;
let observers: { notify: () => void; observe: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }[];
let animations: { play: ReturnType<typeof vi.fn>; pause: ReturnType<typeof vi.fn>; cancel: ReturnType<typeof vi.fn> }[];
const animate = vi.fn();
const originalAnimate = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "animate");
const originalFonts = Object.getOwnPropertyDescriptor(document, "fonts");

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  viewportWidth = 400;
  textWidth = 400;
  observers = [];
  animations = [];
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => viewportWidth);
  vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(() => textWidth);
  Object.defineProperty(HTMLElement.prototype, "animate", { configurable: true, value: animate });
  animate.mockImplementation(() => {
    const animation = { play: vi.fn(), pause: vi.fn(), cancel: vi.fn() };
    animations.push(animation);
    return animation;
  });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe = vi.fn();
      disconnect = vi.fn();
      constructor(public notify: () => void) {
        observers.push(this);
      }
    },
  );
  element = document.createElement("div");
  document.body.appendChild(element);
  root = createRoot(element);
});

afterEach(async () => {
  await act(async () => root.unmount());
  element.remove();
  if (originalAnimate) Object.defineProperty(HTMLElement.prototype, "animate", originalAnimate);
  else Reflect.deleteProperty(HTMLElement.prototype, "animate");
  if (originalFonts) Object.defineProperty(document, "fonts", originalFonts);
  else Reflect.deleteProperty(document, "fonts");
  vi.unstubAllGlobals();
});

const render = async (text = "歌词", playing = true, fontSize = 32, track = "song") => {
  await act(async () =>
    root.render(
      <ScrollingLyricLine
        key={track}
        text={text}
        className="desktop-lyrics-original"
        playing={playing}
        fontSize={fontSize}
      />,
    ),
  );
};

test("short and exactly fitting lyrics do not scroll or duplicate accessible text", async () => {
  textWidth = 399;
  await render();
  expect(animate).not.toHaveBeenCalled();
  textWidth = 400;
  observers[0].notify();
  expect(animate).not.toHaveBeenCalled();
  expect(element.textContent).toBe("歌词");
});

test("overflowing lyrics scroll the full excess width with a pause at both ends", async () => {
  textWidth = 640;
  await render();
  const [frames, options] = animate.mock.calls[0];
  expect(frames.map((frame: Keyframe) => frame.transform)).toEqual([
    "translateX(0)",
    "translateX(0)",
    "translateX(-240px)",
    "translateX(-240px)",
    "translateX(0)",
  ]);
  expect(options).toEqual({ duration: 11600, iterations: Infinity, easing: "linear" });
  expect(frames[1].offset * options.duration).toBeCloseTo(800);
  expect((frames[3].offset - frames[2].offset) * options.duration).toBeCloseTo(800);
});

test("changing the line or switching tracks cancels the old scroll and restarts at the beginning", async () => {
  textWidth = 640;
  await render();
  const first = animations[0];
  await render("新的歌词");
  expect(first.cancel).toHaveBeenCalledOnce();
  expect(animate).toHaveBeenCalledTimes(2);
  const second = animations[1];
  await render("新的歌词", true, 32, "another song");
  expect(second.cancel).toHaveBeenCalledOnce();
  expect(animate).toHaveBeenCalledTimes(3);
  expect(animate.mock.calls[2][0][0].transform).toBe("translateX(0)");
});

test("resizing recalculates overflow, unchanged measurements do not restart, and fitting text stops scrolling", async () => {
  textWidth = 640;
  await render();
  observers[0].notify();
  expect(animate).toHaveBeenCalledOnce();
  viewportWidth = 500;
  observers[0].notify();
  expect(animations[0].cancel).toHaveBeenCalledOnce();
  expect(animate.mock.calls[1][0][2].transform).toBe("translateX(-140px)");
  viewportWidth = 700;
  window.dispatchEvent(new Event("resize"));
  expect(animations[1].cancel).toHaveBeenCalledOnce();
  expect(animate).toHaveBeenCalledTimes(2);
});

test("font size changes recalculate scrolling even when the displayed line is unchanged", async () => {
  textWidth = 640;
  await render();
  textWidth = 800;
  await render("歌词", true, 40);
  expect(animations[0].cancel).toHaveBeenCalledOnce();
  expect(animate.mock.calls[1][0][2].transform).toBe("translateX(-400px)");
});

test("pause and resume preserve the animation position instead of starting again", async () => {
  textWidth = 640;
  await render("歌词", false);
  expect(animations[0].pause).toHaveBeenCalledOnce();
  await render("歌词", true);
  expect(animations[0].play).toHaveBeenCalledOnce();
  await render("歌词", false);
  expect(animations[0].pause).toHaveBeenCalledTimes(2);
  expect(animate).toHaveBeenCalledOnce();
  expect(animations[0].cancel).not.toHaveBeenCalled();
});

test("fonts loading after mount trigger measurement; cleanup cancels animation and observers", async () => {
  const fonts = new EventTarget();
  let loaded!: () => void;
  Object.assign(fonts, {
    ready: new Promise<void>(resolve => {
      loaded = resolve;
    }),
  });
  Object.defineProperty(document, "fonts", { configurable: true, value: fonts });
  await render();
  expect(animate).not.toHaveBeenCalled();
  textWidth = 640;
  await act(async () => loaded());
  expect(animate).toHaveBeenCalledOnce();
  textWidth = 700;
  fonts.dispatchEvent(new Event("loadingdone"));
  expect(animate).toHaveBeenCalledTimes(2);
  await act(async () => root.unmount());
  expect(animations[1].cancel).toHaveBeenCalledOnce();
  expect(observers[0].disconnect).toHaveBeenCalledOnce();
  const calls = animate.mock.calls.length;
  textWidth = 900;
  observers[0].notify();
  fonts.dispatchEvent(new Event("loadingdone"));
  window.dispatchEvent(new Event("resize"));
  expect(animate).toHaveBeenCalledTimes(calls);
});
