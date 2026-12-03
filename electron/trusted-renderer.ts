import type { BrowserWindow, IpcMainEvent, IpcMainInvokeEvent } from "electron";

import path from "node:path";
import { fileURLToPath } from "node:url";

const indexPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../dist/web/index.html");

export function isTrustedRenderer(event: IpcMainEvent | IpcMainInvokeEvent, windows: (BrowserWindow | null)[]) {
  if (!windows.some(win => win && !win.isDestroyed() && event.sender === win.webContents)) return false;
  if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame) return false;
  try {
    const url = new URL(event.senderFrame.url);
    return url.protocol === "file:" && path.resolve(fileURLToPath(url)) === indexPath;
  } catch {
    return false;
  }
}
