const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage, shell } = require('electron');
const path = require('path');
const Store = require('electron-store');
const AutoLaunch = require('auto-launch');
const { Client } = require('@xhayper/discord-rpc');

const store = new Store();

const ROOT_DIR   = path.join(__dirname, '..', '..');
const ASSETS_DIR = path.join(ROOT_DIR, 'assets');

let mainWindow   = null;
let tray         = null;
let rpcClient    = null;
let isConnected  = false;
let manuallyDisconnected = false;
let retryInterval = null;
let isRetrying   = false;

const autoLauncher = new AutoLaunch({
    name: 'Discord Custom RPC',
    path: app.getPath('exe')
});

function isValidUrl(url) {
    try {
        const { protocol } = new URL(url);
        return protocol === 'https:' || protocol === 'http:';
    } catch {
        return false;
    }
}

function buildActivity(settings) {
    const activity = {
        details:        settings.details        || undefined,
        state:          settings.state          || undefined,
        largeImageKey:  settings.largeImageKey  || undefined,
        largeImageText: settings.largeImageText || undefined,
        smallImageKey:  settings.smallImageKey  || undefined,
        smallImageText: settings.smallImageText || undefined,
    };

    if (settings.useTimestamp) {
        activity.startTimestamp = Date.now();
    }

    const buttons = [];
    if (settings.button1Label && settings.button1Url && isValidUrl(settings.button1Url)) {
        buttons.push({ label: settings.button1Label, url: settings.button1Url });
    }
    if (settings.button2Label && settings.button2Url && isValidUrl(settings.button2Url)) {
        buttons.push({ label: settings.button2Label, url: settings.button2Url });
    }
    if (buttons.length > 0) {
        activity.buttons = buttons;
    }

    return activity;
}

function sendToRenderer(channel, payload) {
    if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send(channel, payload);
    }
}

function notifyStatusChange(connected, retrying = false) {
    sendToRenderer('connection-status-changed', { connected, retrying });
}

async function destroyRpcClient() {
    if (!rpcClient) return;
    const client = rpcClient;
    rpcClient = null;
    try {
        await client.user?.clearActivity();
        await client.destroy();
    } catch (_) {}
}

function stopRetryInterval() {
    if (retryInterval) {
        clearInterval(retryInterval);
        retryInterval = null;
    }
    isRetrying = false;
}

async function connectRPC(settings) {
    await destroyRpcClient();

    const client = new Client({ clientId: settings.clientId });

    client.on('disconnected', () => {
        isConnected = false;
        notifyStatusChange(false);

        if (!manuallyDisconnected) {
            const saved = store.get('rpcSettings', {});
            if (saved.autoConnect) {
                startRetryLoop(saved);
            }
        }
    });

    await client.login();
    await client.user?.setActivity(buildActivity(settings));

    rpcClient   = client;
    isConnected = true;
}

function startRetryLoop(settings) {
    if (isRetrying || manuallyDisconnected || isConnected) return false;

    isRetrying = true;
    notifyStatusChange(false, true);

    retryInterval = setInterval(async () => {
        if (manuallyDisconnected || isConnected) {
            stopRetryInterval();
            return;
        }

        try {
            await connectRPC(settings);
            stopRetryInterval();
            notifyStatusChange(true);
        } catch (_) {}
    }, 15000);

    return true;
}

function createWindow() {
    mainWindow = new BrowserWindow({
        width:     500,
        height:    750,
        minWidth:  450,
        minHeight: 600,
        frame:     false,
        backgroundColor: '#1a1a2e',
        icon: path.join(ASSETS_DIR, 'icon.png'),
        webPreferences: {
            nodeIntegration:  false,
            contextIsolation: true,
            preload: path.join(__dirname, 'preload.js')
        }
    });

    mainWindow.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

    mainWindow.on('close', (event) => {
        if (!app.isQuitting) {
            event.preventDefault();
            mainWindow.hide();
        }
    });
}

function createTray() {
    let trayIcon;
    try {
        trayIcon = nativeImage.createFromPath(path.join(ASSETS_DIR, 'icon.png'));
        if (trayIcon.isEmpty()) trayIcon = nativeImage.createEmpty();
    } catch (_) {
        trayIcon = nativeImage.createEmpty();
    }

    tray = new Tray(trayIcon.resize({ width: 16, height: 16 }));
    tray.setToolTip('Discord Custom RPC');

    const contextMenu = Menu.buildFromTemplate([
        {
            label: 'Ouvrir',
            click: () => mainWindow.show()
        },
        { type: 'separator' },
        {
            label: 'Quitter',
            click: () => {
                app.isQuitting = true;
                destroyRpcClient().finally(() => app.quit());
            }
        }
    ]);

    tray.setContextMenu(contextMenu);
    tray.on('double-click', () => mainWindow.show());
}

const DEFAULT_SETTINGS = {
    clientId:       '',
    details:        '',
    state:          '',
    largeImageKey:  '',
    largeImageText: '',
    smallImageKey:  '',
    smallImageText: '',
    button1Label:   '',
    button1Url:     '',
    button2Label:   '',
    button2Url:     '',
    useTimestamp:   false,
    autoConnect:    false,
    autoStart:      false,
};

ipcMain.handle('get-settings', () => store.get('rpcSettings', DEFAULT_SETTINGS));

ipcMain.handle('save-settings', (event, settings) => {
    store.set('rpcSettings', settings);
    return true;
});

ipcMain.handle('get-auto-launch', async () => autoLauncher.isEnabled());

ipcMain.handle('set-auto-launch', async (event, enabled) => {
    if (enabled) {
        await autoLauncher.enable();
    } else {
        await autoLauncher.disable();
    }
    return true;
});

ipcMain.handle('start-rpc', async (event, settings) => {
    try {
        stopRetryInterval();
        manuallyDisconnected = false;

        await connectRPC(settings);
        notifyStatusChange(true);

        return { success: true };
    } catch (error) {
        isConnected = false;
        let errorMsg = error.message;

        if (errorMsg.includes('TIMEOUT') || errorMsg.includes('RPC_CONNECTION_TIMEOUT')) {
            errorMsg = 'Discord non détecté – Discord est-il ouvert ?';
        } else if (errorMsg.includes('Could not connect') || errorMsg.includes('connection closed')) {
            errorMsg = 'Connexion échouée – Discord fermé ou Client ID invalide';
        }

        return { success: false, error: errorMsg };
    }
});

ipcMain.handle('stop-rpc', async () => {
    try {
        stopRetryInterval();
        manuallyDisconnected = true;

        await destroyRpcClient();
        isConnected = false;
        notifyStatusChange(false);

        return { success: true };
    } catch (error) {
        return { success: false, error: error.message };
    }
});

ipcMain.handle('get-connection-status', () => isConnected);

ipcMain.handle('start-retry', async (event, settings) => {
    const started = startRetryLoop(settings);
    return { started };
});

ipcMain.handle('stop-retry', () => {
    stopRetryInterval();
    return { success: true };
});

ipcMain.handle('get-retry-status', () => ({ isRetrying, manuallyDisconnected }));

ipcMain.on('minimize-window', () => mainWindow?.minimize());
ipcMain.on('close-window',    () => mainWindow?.hide());

ipcMain.handle('open-external', (event, url) => {
    if (isValidUrl(url)) shell.openExternal(url);
});

app.whenReady().then(() => {
    createWindow();
    createTray();

    const settings = store.get('rpcSettings');
    if (settings?.clientId && settings?.autoConnect) {
        setTimeout(() => sendToRenderer('auto-connect', null), 2000);
    }
});

app.on('window-all-closed', () => {});

app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
});

app.on('before-quit', () => {
    app.isQuitting = true;
});
