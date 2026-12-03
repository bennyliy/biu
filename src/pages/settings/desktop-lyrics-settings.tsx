import { useEffect, useState } from "react";

import { addToast, Button, Input, Slider, Switch } from "@heroui/react";

import { useCurrentLyrics } from "@/components/lyrics-provider/context";
import { useModalStore } from "@/store/modal";

export default function DesktopLyricsSettings() {
  const { desktop } = useCurrentLyrics();
  const [width, setWidth] = useState(String(desktop.width));
  const [height, setHeight] = useState(String(desktop.height));

  useEffect(() => {
    const { closeFullScreenPlayer, closePlayListDrawer } = useModalStore.getState();
    closeFullScreenPlayer();
    closePlayListDrawer();
  }, []);

  useEffect(() => {
    setWidth(String(desktop.width));
    setHeight(String(desktop.height));
  }, [desktop.width, desktop.height]);

  const update = async (operation: () => Promise<DesktopLyricsState>) => {
    try {
      await operation();
    } catch {
      addToast({ title: "桌面歌词设置保存失败，请重试", color: "danger" });
    }
  };
  const validSize =
    Number.isInteger(Number(width)) && Number(width) > 0 && Number.isInteger(Number(height)) && Number(height) > 0;

  return (
    <div className="space-y-6" aria-label="桌面歌词设置">
      <div>
        <h2>桌面歌词设置</h2>
        <p className="mt-2 text-sm text-zinc-500">修改后自动保存并立即生效，无需在浮窗上悬浮操作。</p>
      </div>
      <div className="flex items-center justify-between">
        <span>显示桌面歌词</span>
        <Switch
          aria-label="显示桌面歌词"
          isSelected={desktop.visible}
          onValueChange={visible => update(() => window.electron.setDesktopLyricsVisible(visible))}
        />
      </div>
      <div className="flex items-center justify-between">
        <div>
          <div>锁定并穿透鼠标</div>
          <p className="mt-1 text-sm text-zinc-500">锁定后可在这里或托盘菜单解锁。</p>
        </div>
        <Switch
          aria-label="锁定桌面歌词"
          isSelected={desktop.locked}
          isDisabled={!desktop.visible}
          onValueChange={locked => update(() => window.electron.setDesktopLyricsLocked(locked))}
        />
      </div>
      <Slider
        label="歌词字号"
        aria-label="桌面歌词字号"
        value={desktop.fontSize}
        minValue={18}
        maxValue={64}
        step={1}
        getValue={value => `${value}px`}
        onChange={value => update(() => window.electron.setDesktopLyricsFontSize(Number(value)))}
      />
      <Slider
        label="歌词透明度"
        aria-label="桌面歌词透明度"
        value={Math.round((1 - desktop.opacity) * 100)}
        minValue={0}
        maxValue={100}
        step={5}
        getValue={value => `${value}%`}
        onChange={value =>
          update(() => window.electron.setDesktopLyricsAppearance({ opacity: 1 - Number(value) / 100 }))
        }
      />
      <div className="flex items-center justify-between">
        <label htmlFor="desktop-lyrics-settings-color">歌词颜色</label>
        <div className="flex items-center gap-3">
          <span className="text-sm text-zinc-500">{desktop.color.toUpperCase()}</span>
          <input
            id="desktop-lyrics-settings-color"
            type="color"
            aria-label="桌面歌词颜色"
            className="h-9 w-14 cursor-pointer rounded border border-zinc-300"
            value={desktop.color}
            onChange={event => {
              const color = event.currentTarget.value;
              void update(() => window.electron.setDesktopLyricsAppearance({ color }));
            }}
          />
        </div>
      </div>
      <div className="space-y-3">
        <div>窗口大小</div>
        <div className="flex items-end gap-3">
          <Input
            label="窗口宽度"
            aria-label="桌面歌词窗口宽度"
            type="number"
            min={1}
            max={10000}
            value={width}
            onValueChange={setWidth}
            isDisabled={desktop.locked}
            endContent={<span>px</span>}
          />
          <Input
            label="窗口高度"
            aria-label="桌面歌词窗口高度"
            type="number"
            min={1}
            max={10000}
            value={height}
            onValueChange={setHeight}
            isDisabled={desktop.locked}
            endContent={<span>px</span>}
          />
          <Button
            color="primary"
            className="shrink-0"
            isDisabled={desktop.locked || !validSize}
            onPress={() => update(() => window.electron.setDesktopLyricsSize(Number(width), Number(height)))}
          >
            应用大小
          </Button>
        </div>
        <p className="text-sm text-zinc-500">
          解锁后可拖动浮窗右边缘、下边缘或右下角调整大小，拖动歌词区域可移动位置。
        </p>
      </div>
      <div className="rounded-medium bg-default-100 overflow-hidden p-5 text-center">
        <div
          style={{
            fontSize: desktop.fontSize,
            opacity: desktop.opacity,
            color: desktop.color,
            textShadow: "0 1px 3px #000",
          }}
          className="truncate font-bold"
        >
          桌面歌词效果预览
        </div>
      </div>
    </div>
  );
}
