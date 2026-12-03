import { contextBridge, ipcRenderer } from "electron";

import { channel } from "./ipc/channel";

const api: DesktopLyricsAPI = {
  getSnapshot: () => ipcRenderer.invoke(channel.desktopLyrics.getSnapshot),
  onFrame: callback => {
    const handler = (_: Electron.IpcRendererEvent, frame: DesktopLyricsFrame) => callback(frame);
    ipcRenderer.on(channel.desktopLyrics.frame, handler);
    return () => ipcRenderer.removeListener(channel.desktopLyrics.frame, handler);
  },
  onState: callback => {
    const handler = (_: Electron.IpcRendererEvent, state: DesktopLyricsState) => callback(state);
    ipcRenderer.on(channel.desktopLyrics.state, handler);
    return () => ipcRenderer.removeListener(channel.desktopLyrics.state, handler);
  },
  onHover: callback => {
    const handler = (_: Electron.IpcRendererEvent, hovered: boolean) => callback(hovered);
    ipcRenderer.on(channel.desktopLyrics.hover, handler);
    return () => ipcRenderer.removeListener(channel.desktopLyrics.hover, handler);
  },
  close: () => ipcRenderer.invoke(channel.desktopLyrics.setVisible, false),
  setLocked: locked => ipcRenderer.invoke(channel.desktopLyrics.setLocked, locked),
  setFontSize: size => ipcRenderer.invoke(channel.desktopLyrics.setFontSize, size),
  setSize: (width, height) => ipcRenderer.invoke(channel.desktopLyrics.setSize, width, height),
  setAppearance: appearance => ipcRenderer.invoke(channel.desktopLyrics.setAppearance, appearance),
};

contextBridge.exposeInMainWorld("desktopLyrics", api);
