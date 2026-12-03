import { useLayoutEffect, useRef } from "react";

interface Props {
  text: string;
  className: string;
  playing: boolean;
  fontSize: number;
}

export default function ScrollingLyricLine({ text, className, playing, fontSize }: Props) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  const animationRef = useRef<Animation | null>(null);
  const playingRef = useRef(playing);

  useLayoutEffect(() => {
    playingRef.current = playing;
    if (playing) animationRef.current?.play();
    else animationRef.current?.pause();
  }, [playing]);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const content = textRef.current;
    if (!viewport || !content) return;
    let disposed = false;
    let previousDistance: number | undefined;
    const measure = () => {
      if (disposed) return;
      const distance = Math.max(0, content.scrollWidth - viewport.clientWidth);
      if (distance === previousDistance) return;
      previousDistance = distance;
      animationRef.current?.cancel();
      animationRef.current = null;
      if (viewport.clientWidth === 0 || distance <= 1) return;

      // 首尾稍作停留，按固定速度往返；换行或尺寸变化时从句首重新开始。
      const hold = 800;
      const travel = (distance / 48) * 1000;
      const duration = travel * 2 + hold * 2;
      const animation = content.animate(
        [
          { transform: "translateX(0)", offset: 0 },
          { transform: "translateX(0)", offset: hold / duration },
          { transform: `translateX(-${distance}px)`, offset: (hold + travel) / duration },
          { transform: `translateX(-${distance}px)`, offset: (hold * 2 + travel) / duration },
          { transform: "translateX(0)", offset: 1 },
        ],
        { duration, iterations: Infinity, easing: "linear" },
      );
      animationRef.current = animation;
      if (!playingRef.current) animation.pause();
    };
    measure();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    observer?.observe(viewport);
    observer?.observe(content);
    window.addEventListener("resize", measure);
    const fonts = document.fonts;
    void fonts?.ready.then(measure);
    fonts?.addEventListener("loadingdone", measure);
    return () => {
      disposed = true;
      observer?.disconnect();
      window.removeEventListener("resize", measure);
      fonts?.removeEventListener("loadingdone", measure);
      animationRef.current?.cancel();
      animationRef.current = null;
    };
  }, [text, fontSize]);

  return (
    <div ref={viewportRef} className={className} title={text}>
      <span ref={textRef} className="desktop-lyrics-line-text">
        {text}
      </span>
    </div>
  );
}
