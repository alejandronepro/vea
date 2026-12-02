import { app, BrowserWindow, dialog, shell } from 'electron';
import fs from 'fs';
import path from 'path';
import type { BackupResult } from '../shared/ipc';
import { getControlWindow } from './windows';

/** Big enough for any program; a guard, not a limit anyone meets. */
const MAX_HTML = 2_000_000;

/**
 * Save a program as a PDF, for the bulletin or to send round.
 *
 * The renderer lays the page out as HTML (it knows the program and the
 * language); main prints it in a hidden window with scripts off, asks where to
 * save it, and opens it. The HTML is treated as untrusted: it only ever
 * becomes a picture on paper.
 */
export async function saveProgramPdf(html: unknown, name: unknown): Promise<BackupResult> {
  if (typeof html !== 'string' || html.length > MAX_HTML) return { ok: false, error: 'Programa no válido.' };
  const base = (typeof name === 'string' ? name : 'Programa').replace(/[\\/:*?"<>|\n\r]+/g, ' ').trim().slice(0, 80) || 'Programa';

  const parent = getControlWindow() ?? BrowserWindow.getFocusedWindow();
  const options: Electron.SaveDialogOptions = {
    title: 'Guardar el programa',
    defaultPath: path.join(app.getPath('documents'), `${base}.pdf`),
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  };
  const picked = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options);
  if (picked.canceled || !picked.filePath) return { ok: false };

  const page = new BrowserWindow({
    show: false,
    webPreferences: { javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  try {
    await page.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    const pdf = await page.webContents.printToPDF({ pageSize: 'Letter', printBackground: true });
    fs.writeFileSync(picked.filePath, pdf);
    void shell.openPath(picked.filePath);
    return { ok: true, file: picked.filePath };
  } catch (err) {
    return { ok: false, error: `No se pudo guardar el PDF: ${err instanceof Error ? err.message : String(err)}` };
  } finally {
    page.destroy();
  }
}
