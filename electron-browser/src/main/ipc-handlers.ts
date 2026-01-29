import { ipcMain } from 'electron';
import { BrowserManager } from './browser-manager';
import type Store from 'electron-store';


export function setupIpcHandlers(browserManager: BrowserManager, store: Store) {
  // Settings management
  ipcMain.handle('get-setting', async (_event, key: string) => {
    return store.get(key);
  });

  ipcMain.handle('set-setting', async (_event, key: string, value: any) => {
    store.set(key, value);
    return { success: true };
  });

  ipcMain.handle('get-all-settings', async () => {
    return store.store;
  });

  // Browser mode toggle
  ipcMain.handle('show-browser-view', async () => {
    browserManager.showBrowserView();
    return { success: true };
  });

  ipcMain.handle('hide-browser-view', async () => {
    browserManager.hideBrowserView();
    return { success: true };
  });

  // Resize browser view based on chat width
  ipcMain.handle('resize-browser-view', async (_event, chatWidthPercent: number) => {
    try {
      browserManager.resizeBrowserView(chatWidthPercent);
      return { success: true };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  });

  // Browser navigation - back
  ipcMain.handle('browser-back', async () => {
    try {
      const success = browserManager.goBack();
      return { success };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  });

  // Browser navigation - forward
  ipcMain.handle('browser-forward', async () => {
    try {
      const success = browserManager.goForward();
      return { success };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  });

  // Check browser navigation state
  ipcMain.handle('get-browser-nav-state', async () => {
    try {
      return {
        success: true,
        canGoBack: browserManager.canGoBack(),
        canGoForward: browserManager.canGoForward(),
      };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  });

  // Get current URL and page info
  ipcMain.handle('get-current-url', async () => {
    return {
      url: browserManager.getCurrentUrl(),
      title: browserManager.getPageTitle(),
    };
  });

  // Navigate to URL (basic navigation only, no automation)
  ipcMain.handle('navigate-to-url', async (_event, url: string) => {
    try {
      await browserManager.navigateToUrl(url);
      return { success: true, url: browserManager.getCurrentUrl() };
    } catch (error: any) {
      return { success: false, error: error.message };
    }
  });
}
