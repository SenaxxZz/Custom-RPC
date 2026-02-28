const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
    getSettings:              ()           => ipcRenderer.invoke('get-settings'),
    saveSettings:             (settings)   => ipcRenderer.invoke('save-settings', settings),
    getAutoLaunch:            ()           => ipcRenderer.invoke('get-auto-launch'),
    setAutoLaunch:            (enabled)    => ipcRenderer.invoke('set-auto-launch', enabled),
    startRPC:                 (settings)   => ipcRenderer.invoke('start-rpc', settings),
    stopRPC:                  ()           => ipcRenderer.invoke('stop-rpc'),
    getConnectionStatus:      ()           => ipcRenderer.invoke('get-connection-status'),
    startRetry:               (settings)   => ipcRenderer.invoke('start-retry', settings),
    stopRetry:                ()           => ipcRenderer.invoke('stop-retry'),
    getRetryStatus:           ()           => ipcRenderer.invoke('get-retry-status'),
    minimizeWindow:           ()           => ipcRenderer.send('minimize-window'),
    closeWindow:              ()           => ipcRenderer.send('close-window'),
    onAutoConnect:            (callback)   => ipcRenderer.once('auto-connect', callback),
    onConnectionStatusChanged:(callback)   => ipcRenderer.on('connection-status-changed', callback),
    openExternal:             (url)        => ipcRenderer.invoke('open-external', url),
});
