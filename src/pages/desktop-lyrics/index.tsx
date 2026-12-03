import type { PointerEvent } from "react";
import { useEffect, useRef, useState } from "react";

import {
  RiAddLine,
  RiCloseLine,
  RiContrastDropLine,
  RiDragMove2Line,
  RiLockLine,
  RiSubtractLine,
} from "@remixicon/react";

import ScrollingLyricLine from "./scrolling-line";

import "./style.css";

export default function DesktopLyrics() {
  const [frame, setFrame] = useState<DesktopLyricsFrame>({
    title: "Biu 桌面歌词",
    text: "等待播放器同步…",
    translation: "",
    isPlaying: false,
    loading: false,
  });
  const [state, setState] = useState<DesktopLyricsState>({
    visible: true,
    locked: false,
    fontSize: 32,
    width: 880,
    height: 180,
    opacity: 1,
    color: "#ffe275",
  });
  const [error, setError] = useState("");
  const [hovered, setHovered] = useState(false);
  const [resizing, setResizing] = useState(false);
  const resizeRef = useRef<{
    pointer: number;
    x: number;
    y: number;
    width: number;
    height: number;
    direction: "right" | "bottom" | "corner";
  } | null>(null);
  const resizeFrameRef = useRef<number | null>(null);

  useEffect(() => {
    let canceled = false;
    let receivedFrame = false;
    let receivedState = false;
    let receivedHover = false;
    const api = window.desktopLyrics;
    const unsubscribeFrame = api.onFrame(value => {
      receivedFrame = true;
      setFrame(value);
    });
    const unsubscribeState = api.onState(value => {
      receivedState = true;
      setState(value);
    });
    const unsubscribeHover = api.onHover(value => {
      receivedHover = true;
      setHovered(value);
    });
    void api
      .getSnapshot()
      .then(snapshot => {
        if (canceled) return;
        if (!receivedFrame) setFrame(snapshot.frame);
        if (!receivedState) setState(snapshot.state);
        if (!receivedHover) setHovered(snapshot.hovered);
      })
      .catch(() => {
        if (!canceled) setError("连接播放器失败，请重新打开桌面歌词");
      });
    return () => {
      canceled = true;
      unsubscribeFrame();
      unsubscribeState();
      unsubscribeHover();
      if (resizeFrameRef.current !== null) cancelAnimationFrame(resizeFrameRef.current);
    };
  }, []);

  const act = async (operation: () => Promise<DesktopLyricsState>) => {
    try {
      await operation();
      setError("");
    } catch {
      setError("操作失败，请从主界面重试");
    }
  };

  const startResize = (event: PointerEvent<HTMLButtonElement>, direction: "right" | "bottom" | "corner") => {
    if (event.button !== 0 || state.locked) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setResizing(true);
    resizeRef.current = {
      pointer: event.pointerId,
      x: event.screenX,
      y: event.screenY,
      width: state.width,
      height: state.height,
      direction,
    };
  };
  const resize = (event: PointerEvent<HTMLButtonElement>) => {
    const start = resizeRef.current;
    if (!start || start.pointer !== event.pointerId) return;
    const width = start.width + (start.direction === "bottom" ? 0 : event.screenX - start.x);
    const height = start.height + (start.direction === "right" ? 0 : event.screenY - start.y);
    if (resizeFrameRef.current !== null) cancelAnimationFrame(resizeFrameRef.current);
    resizeFrameRef.current = requestAnimationFrame(() => {
      resizeFrameRef.current = null;
      void act(() => window.desktopLyrics.setSize(width, height));
    });
  };
  const finishResize = (event: PointerEvent<HTMLButtonElement>) => {
    if (resizeRef.current?.pointer !== event.pointerId) return;
    resizeRef.current = null;
    setResizing(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  };

  return (
    <div className="desktop-lyrics" data-locked={state.locked} data-hovered={!state.locked && (hovered || resizing)}>
      {!state.locked && (
        <div className="desktop-lyrics-toolbar">
          <span className="desktop-lyrics-title" title="拖动歌词区域可移动窗口">
            <RiDragMove2Line size={14} aria-hidden="true" />
            <span>
              {frame.title}
              {frame.trackId && !frame.isPlaying ? " · 已暂停" : ""}
            </span>
          </span>
          <div className="desktop-lyrics-font-control">
            <button
              type="button"
              title="缩小字号"
              aria-label="缩小字号"
              disabled={state.fontSize <= 18}
              onClick={() => act(() => window.desktopLyrics.setFontSize(state.fontSize - 2))}
            >
              <RiSubtractLine size={16} aria-hidden="true" />
            </button>
            <output title="当前字号">{state.fontSize}</output>
            <button
              type="button"
              title="放大字号"
              aria-label="放大字号"
              disabled={state.fontSize >= 64}
              onClick={() => act(() => window.desktopLyrics.setFontSize(state.fontSize + 2))}
            >
              <RiAddLine size={16} aria-hidden="true" />
            </button>
          </div>
          <span className="desktop-lyrics-divider" aria-hidden="true" />
          <label className="desktop-lyrics-color-control" title="修改歌词颜色">
            <input
              type="color"
              aria-label="歌词颜色"
              value={state.color}
              onChange={event => {
                const color = event.currentTarget.value;
                void act(() => window.desktopLyrics.setAppearance({ color }));
              }}
            />
          </label>
          <label className="desktop-lyrics-opacity-control" title="仅调整歌词文字透明度，不影响工具栏">
            <RiContrastDropLine size={16} aria-hidden="true" />
            <input
              type="range"
              aria-label="歌词透明度"
              min={0}
              max={100}
              step={5}
              value={Math.round((1 - state.opacity) * 100)}
              onChange={event => {
                const opacity = 1 - Number(event.currentTarget.value) / 100;
                void act(() => window.desktopLyrics.setAppearance({ opacity }));
              }}
            />
            <output>{Math.round((1 - state.opacity) * 100)}%</output>
          </label>
          <span className="desktop-lyrics-divider" aria-hidden="true" />
          <button
            type="button"
            title="锁定并穿透鼠标；可从主界面或托盘解锁"
            aria-label="锁定桌面歌词"
            onClick={() => act(() => window.desktopLyrics.setLocked(true))}
          >
            <RiLockLine size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="desktop-lyrics-close"
            title="关闭桌面歌词"
            aria-label="关闭桌面歌词"
            onClick={() => act(() => window.desktopLyrics.close())}
          >
            <RiCloseLine size={18} aria-hidden="true" />
          </button>
        </div>
      )}
      <div
        className="desktop-lyrics-lines"
        style={{ fontSize: state.fontSize, opacity: state.opacity, color: state.color }}
      >
        <ScrollingLyricLine
          key={`${frame.trackId || ""}:original`}
          className="desktop-lyrics-original"
          text={frame.text}
          playing={frame.isPlaying}
          fontSize={state.fontSize}
        />
        {(frame.translation || error) && (
          <ScrollingLyricLine
            key={`${frame.trackId || ""}:translation`}
            className="desktop-lyrics-translation"
            text={error || frame.translation}
            playing={frame.isPlaying}
            fontSize={state.fontSize}
          />
        )}
      </div>
      {!state.locked &&
        (["right", "bottom", "corner"] as const).map(direction => (
          <button
            type="button"
            key={direction}
            className={`desktop-lyrics-resize desktop-lyrics-resize-${direction}`}
            aria-label={
              direction === "corner"
                ? "调整桌面歌词窗口大小"
                : direction === "right"
                  ? "调整桌面歌词窗口宽度"
                  : "调整桌面歌词窗口高度"
            }
            title={`拖动调整窗口大小（${state.width} × ${state.height}）`}
            onPointerDown={event => startResize(event, direction)}
            onPointerMove={resize}
            onPointerUp={finishResize}
            onPointerCancel={finishResize}
            onLostPointerCapture={() => {
              resizeRef.current = null;
              setResizing(false);
            }}
          />
        ))}
    </div>
  );
}
