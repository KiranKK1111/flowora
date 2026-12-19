/** Integration with the native window: launch files, drops, closing, window buttons. */
import { isTauri } from '@tauri-apps/api/core';
import { confirmDiscardAll, openPaths } from '@/documents/actions';
import { clearDrafts, flushDrafts, restoreSession, startDrafts, stopDrafts } from '@/documents/drafts';
import { takeLaunchFiles } from '@/files/fs';
import { getState, hasUnsavedWork, setState, toast } from '@/state/store';

type Unlisten = () => void;

/** Restoring the last session and opening launch files happens once per run. */
let started: Promise<void> | null = null;

async function startSession(): Promise<void> {
  const drafts = await restoreSession();
  if (drafts > 0) {
    toast('info', drafts === 1 ? 'Restored 1 unsaved draft from last time.' : `Restored ${drafts} unsaved drafts from last time.`);
  }
  startDrafts();
  const launch = await takeLaunchFiles();
  if (launch.length) await openPaths(launch);
}

const withTimeout = (work: Promise<unknown>, ms: number): Promise<unknown> =>
  Promise.race([work, new Promise((resolve) => setTimeout(resolve, ms))]);

async function appWindow() {
  const { getCurrentWindow } = await import('@tauri-apps/api/window');
  return getCurrentWindow();
}

/** Wires the app to the desktop shell. Returns a cleanup function. */
export async function initShell(onMaximizeChange: (maximized: boolean) => void): Promise<Unlisten> {
  if (!isTauri()) {
    setState({ ready: true });
    return () => {};
  }
  const [{ listen }, { getCurrentWebview }, win] = await Promise.all([
    import('@tauri-apps/api/event'),
    import('@tauri-apps/api/webview'),
    appWindow(),
  ]);
  const cleanups: Unlisten[] = [];

  // Files from "Open with", a double-clicked .prismnote, or a second launch.
  cleanups.push(await listen<string[]>('flowora://open-files', (event) => void openPaths(event.payload)));
  cleanups.push(
    await getCurrentWebview().onDragDropEvent((event) => {
      if (event.payload.type === 'drop' && event.payload.paths.length) void openPaths(event.payload.paths);
    }),
  );

  // Closing never loses work. By default everything unsaved is kept as drafts
  // and comes back next time; with that turned off, the app asks instead.
  let closing = false;
  cleanups.push(
    await win.onCloseRequested(async (event) => {
      if (getState().settings.keepDrafts) {
        await withTimeout(flushDrafts(), 3000);
        return;
      }
      if (hasUnsavedWork(getState())) {
        event.preventDefault();
        if (closing) return;
        closing = true;
        try {
          if (await confirmDiscardAll('Quit')) {
            stopDrafts();
            await withTimeout(clearDrafts(), 3000);
            await win.destroy();
          }
        } finally {
          closing = false;
        }
        return;
      }
      stopDrafts();
      await withTimeout(clearDrafts(), 3000);
    }),
  );

  // Write drafts promptly whenever the window is left.
  const onLeave = () => void flushDrafts();
  window.addEventListener('blur', onLeave);
  cleanups.push(() => window.removeEventListener('blur', onLeave));

  const syncMaximized = async () => onMaximizeChange(await win.isMaximized());
  cleanups.push(await win.onResized(() => void syncMaximized()));
  void syncMaximized();

  started ??= startSession().finally(() => setState({ ready: true }));
  await started;

  return () => cleanups.forEach((stop) => stop());
}

export async function minimizeWindow(): Promise<void> {
  if (isTauri()) await (await appWindow()).minimize();
}

export async function toggleMaximizeWindow(): Promise<void> {
  if (isTauri()) await (await appWindow()).toggleMaximize();
}

export async function closeWindow(): Promise<void> {
  if (isTauri()) await (await appWindow()).close();
}

export async function setWindowTitle(title: string): Promise<void> {
  document.title = title;
  if (isTauri()) {
    try {
      await (await appWindow()).setTitle(title);
    } catch {
      /* the title is cosmetic */
    }
  }
}
