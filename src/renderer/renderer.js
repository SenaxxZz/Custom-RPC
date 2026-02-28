'use strict';

document.addEventListener('DOMContentLoaded', async () => {
    const clientIdInput = document.getElementById('clientId');
    const detailsInput = document.getElementById('details');
    const stateInput = document.getElementById('state');
    const largeImageKeyInput = document.getElementById('largeImageKey');
    const largeImageTextInput = document.getElementById('largeImageText');
    const smallImageKeyInput = document.getElementById('smallImageKey');
    const smallImageTextInput = document.getElementById('smallImageText');
    const button1LabelInput = document.getElementById('button1Label');
    const button1UrlInput = document.getElementById('button1Url');
    const button2LabelInput = document.getElementById('button2Label');
    const button2UrlInput = document.getElementById('button2Url');
    const useTimestampToggle = document.getElementById('useTimestamp');
    const autoStartToggle = document.getElementById('autoStart');
    const autoConnectToggle = document.getElementById('autoConnect');

    const startBtn = document.getElementById('start-btn');
    const stopBtn = document.getElementById('stop-btn');
    const minimizeBtn = document.getElementById('minimize-btn');
    const closeBtn = document.getElementById('close-btn');
    const devPortalLink = document.getElementById('dev-portal-link');
    const statusIndicator = document.getElementById('status-indicator');
    const statusText = statusIndicator.querySelector('.status-text');
    const errorMessage = document.getElementById('error-message');

    async function loadSettings() {
        const settings = await window.electronAPI.getSettings();
        clientIdInput.value = settings.clientId || '';
        detailsInput.value = settings.details || '';
        stateInput.value = settings.state || '';
        largeImageKeyInput.value = settings.largeImageKey || '';
        largeImageTextInput.value = settings.largeImageText || '';
        smallImageKeyInput.value = settings.smallImageKey || '';
        smallImageTextInput.value = settings.smallImageText || '';
        button1LabelInput.value = settings.button1Label || '';
        button1UrlInput.value = settings.button1Url || '';
        button2LabelInput.value = settings.button2Label || '';
        button2UrlInput.value = settings.button2Url || '';
        useTimestampToggle.checked = settings.useTimestamp || false;
        autoConnectToggle.checked = settings.autoConnect || false;

        const autoLaunchEnabled = await window.electronAPI.getAutoLaunch();
        autoStartToggle.checked = autoLaunchEnabled;
    }

    function getSettings() {
        return {
            clientId: clientIdInput.value.trim(),
            details: detailsInput.value.trim(),
            state: stateInput.value.trim(),
            largeImageKey: largeImageKeyInput.value.trim(),
            largeImageText: largeImageTextInput.value.trim(),
            smallImageKey: smallImageKeyInput.value.trim(),
            smallImageText: smallImageTextInput.value.trim(),
            button1Label: button1LabelInput.value.trim(),
            button1Url: button1UrlInput.value.trim(),
            button2Label: button2LabelInput.value.trim(),
            button2Url: button2UrlInput.value.trim(),
            useTimestamp: useTimestampToggle.checked,
            autoConnect: autoConnectToggle.checked
        };
    }

    async function saveSettings() {
        const settings = getSettings();
        await window.electronAPI.saveSettings(settings);
    }

    const inputs = [
        clientIdInput, detailsInput, stateInput,
        largeImageKeyInput, largeImageTextInput,
        smallImageKeyInput, smallImageTextInput,
        button1LabelInput, button1UrlInput,
        button2LabelInput, button2UrlInput
    ];

    inputs.forEach(input => {
        input.addEventListener('change', saveSettings);
        input.addEventListener('blur', saveSettings);
    });

    [useTimestampToggle, autoConnectToggle].forEach(toggle => {
        toggle.addEventListener('change', saveSettings);
    });

    autoStartToggle.addEventListener('change', async () => {
        await window.electronAPI.setAutoLaunch(autoStartToggle.checked);
    });

    function showError(message) {
        errorMessage.textContent = message;
        errorMessage.classList.add('visible');
        clearTimeout(showError._timer);
        showError._timer = setTimeout(() => {
            errorMessage.classList.remove('visible');
        }, 5000);
    }

    function updateStatus(connected, retrying = false) {
        if (connected) {
            statusIndicator.classList.add('connected');
            statusIndicator.classList.remove('retrying');
            statusText.textContent = 'Actif';
            startBtn.disabled = true;
            stopBtn.disabled = false;
        } else if (retrying) {
            statusIndicator.classList.remove('connected');
            statusIndicator.classList.add('retrying');
            statusText.textContent = 'En attente de Discord...';
            startBtn.disabled = true;
            stopBtn.disabled = false;
        } else {
            statusIndicator.classList.remove('connected');
            statusIndicator.classList.remove('retrying');
            statusText.textContent = 'Inactif';
            startBtn.disabled = false;
            stopBtn.disabled = true;
        }
    }

    startBtn.addEventListener('click', async () => {
        const settings = getSettings();

        if (!settings.clientId) {
            showError('Client ID manquant');
            return;
        }

        startBtn.disabled = true;
        startBtn.innerHTML = '<span class="btn-icon">⏳</span> Connexion...';

        try {
            const result = await window.electronAPI.startRPC(settings);

            if (result.success) {
                updateStatus(true);
                await saveSettings();
            } else {
                showError(result.error);
                startBtn.disabled = false;
            }
        } catch (err) {
            showError('Erreur inattendue : ' + err.message);
            startBtn.disabled = false;
        } finally {
            startBtn.innerHTML = '<span class="btn-icon">▶</span> Lancer';
        }
    });

    stopBtn.addEventListener('click', async () => {
        await window.electronAPI.stopRetry();
        const result = await window.electronAPI.stopRPC();
        if (result.success) {
            updateStatus(false);
        } else {
            showError(`Erreur: ${result.error}`);
        }
    });

    minimizeBtn.addEventListener('click', () => {
        window.electronAPI.minimizeWindow();
    });

    closeBtn.addEventListener('click', () => {
        window.electronAPI.closeWindow();
    });

    devPortalLink.addEventListener('click', (e) => {
        e.preventDefault();
        window.electronAPI.openExternal('https://discord.com/developers/applications');
    });

    window.electronAPI.onAutoConnect(async () => {
        const settings = getSettings();
        if (!settings.clientId) return;

        try {
            const result = await window.electronAPI.startRPC(settings);
            if (result.success) {
                updateStatus(true);
            } else {
                const retryResult = await window.electronAPI.startRetry(settings);
                if (retryResult.started) {
                    updateStatus(false, true);
                }
            }
        } catch (err) {
            console.error('Auto-connect failed:', err);
        }
    });

    window.electronAPI.onConnectionStatusChanged((event, { connected, retrying }) => {
        updateStatus(connected, retrying);
    });

    const isConnected = await window.electronAPI.getConnectionStatus();
    const retryStatus = await window.electronAPI.getRetryStatus();
    updateStatus(isConnected, retryStatus.isRetrying);

    await loadSettings();
});
