/* detects and initialises the chrome LanguageModel api, handles the download flow and session creation */

import { state } from './state.js';
import { dom } from './dom.js';
import { setStatus, openModal, closeModal, showError, updateSendBtn } from './ui.js';
import { loadSettings } from './settings.js';
import { getGpuName } from './utils.js';

// https://developer.chrome.com/docs/ai/prompt-api
const MODEL_LANGS = ['en', 'es', 'ja', 'de', 'fr'];

const isEdge = /Edg\//.test(navigator.userAgent);
export const browserName = isEdge ? 'Edge' : 'Chrome';
export const modelName = isEdge ? 'Edge AI' : 'Gemini Nano';

export async function initModel() {
    // https://stackoverflow.com/questions/4900436/how-to-detect-the-installed-chrome-version
    if (!self.LanguageModel) {
        setStatus('unavailable', 'API unavailable');
        const match = navigator.userAgent.match(/Chrom(e|ium)\/([0-9]+)\./);
        const required = isEdge ? '158+' : '148+';
        const versionLine = match
            ? 'Your ' + browserName + ' version: ' + match[2] + ', required: ' + required + '.'
            : 'Could not detect your Chrome version (required: ' + required + ').';
        const browserHelp = isEdge
            ? 'Update Edge, or open edge://flags, search for "Prompt API", set it to "Enabled" and restart. '
            : 'Make sure chrome://flags/#prompt-api-for-gemini-nano is not set to "Disabled". ' +
              'Some Chromium-based browsers (Brave, Helium, etc.) may have disabled or removed this component, ' +
              'check chrome://components and make sure "Optimization Guide On Device Model" is present and up to date. ' +
              'See <a href="https://developer.chrome.com/docs/ai/built-in-apis" target="_blank" rel="noopener noreferrer">Chrome built-in AI docs</a> for more info. ';
        showError(
            'LanguageModel API not found. ' + versionLine + ' ' + browserHelp +
            'If you think this is a bug, please <a href="https://github.com/nay-cat/ChromeChat/issues" target="_blank" rel="noopener noreferrer">open an issue on GitHub</a>.'
        );
        return;
    }

    const keepWaitingBtn = document.createElement('button');
    keepWaitingBtn.textContent = 'I am using Chrome, keep waiting';
    keepWaitingBtn.className = 'btn-secondary';
    keepWaitingBtn.onclick = function () {
        closeModal();
        setStatus('checking', 'Checking model...');
    };

    const timeoutHandle = setTimeout(() => {
        setStatus('checking', 'Still checking...');
        showError(
            'ChromeChat detected the LanguageModel API but it is not responding. ' +
            'This usually happens with Chromium-based browsers (Brave, Helium, etc.) that expose the API but don\'t fully implement it, ' +
            'or with a modified version of Chrome where the underlying model component is missing or disabled. ' +
            'Check chrome://components and make sure "Optimization Guide On Device Model" is installed and up to date. ' +
            'If you think this is a bug, please <a href="https://github.com/nay-cat/ChromeChat/issues" target="_blank" rel="noopener noreferrer">open an issue on GitHub</a>.'
        );
        dom.setupError.querySelector('.setup-error-actions').appendChild(keepWaitingBtn);
    }, 75000);

    try {
        let langs = getSelectedLangs();
        let availability = await LanguageModel.availability(modelOptions(langs));

        // a single unsupported language makes the whole request unavailable
        if (availability === 'unavailable' && langs.join() !== 'en') {
            langs = ['en'];
            availability = await LanguageModel.availability(modelOptions(langs));
        }

        clearTimeout(timeoutHandle);
        keepWaitingBtn.remove();

        if (availability === 'unavailable') {
            setStatus('unavailable', 'Model unavailable');
            showError(modelName + ' is not available on this device. Open ' + browserName.toLowerCase() + '://on-device-internals to see why.');
            if (!isEdge) showCompatBox();
            return;
        }

        if (availability === 'downloadable') {
            showLangAndDownload();
            return;
        }

        if (availability === 'downloading') {
            setStatus('downloading', 'Downloading...');
            openModal('Downloading model...', browserName + ' is downloading the model. This only happens once.');
            // create() needs a user gesture until the download ends, so on page load we can only poll
            setTimeout(initModel, 5000);
            return;
        }

        await prepareModel(langs);
    } catch (err) {
        clearTimeout(timeoutHandle);
        keepWaitingBtn.remove();
        setStatus('unavailable', 'Error');
        showError('Initialization error: ' + err.message);
    }
}

function getSelectedLangs() {
    const saved = localStorage.getItem('cc_langs');

    if (saved) {
        try {
            const parsed = JSON.parse(saved);
            if (Array.isArray(parsed) && parsed.length > 0) {
                return parsed;
            }
        } catch (err) {
            console.warn('Could not parse saved languages, using default:', err.message);
        }
    }

    // when the model is already installed the language picker never shows, so follow the browser
    const browserLangs = navigator.languages
        .map(function (lang) { return lang.split('-')[0]; })
        .filter(function (lang) { return MODEL_LANGS.includes(lang); });
    return [...new Set(['en', ...browserLangs])];
}

/* availability() and create() must get the same options. edge does not document languages, so it gets none */
function modelOptions(langs) {
    if (isEdge) return {};

    const text = [{ type: 'text', languages: langs }];
    return { expectedInputs: text, expectedOutputs: text };
}

function showLangAndDownload() {
    setStatus('downloading', 'Model not downloaded');
    openModal('Download model', 'Choose the languages you need and download the model.');
    dom.setupLang.classList.remove('hidden');

    const savedLangs = getSelectedLangs();

    dom.langGrid.querySelectorAll('input[type="checkbox"]').forEach(function (checkbox) {
        checkbox.checked = savedLangs.includes(checkbox.value);
    });

    dom.setupDownloadBtn.onclick = function () {
        const checked = Array.from(dom.langGrid.querySelectorAll('input:checked'));
        const langs = checked.length ? checked.map(function (cb) { return cb.value; }) : ['en'];
        localStorage.setItem('cc_langs', JSON.stringify(langs));
        downloadNano(langs);
    };
}

function showCompatBox() {
    const cores = navigator.hardwareConcurrency;
    const ram = navigator.deviceMemory;
    const cpuOk = ram >= 16 && cores >= 4;

    document.getElementById('compat-gpu').textContent =
        'GPU: ' + (getGpuName() || 'not detected') + ' (need more than 4 GB of VRAM, the browser cannot read it)';
    document.getElementById('compat-cpu').textContent =
        'or CPU: ' + (cores || '?') + ' cores, ' + (ram || '?') + ' GB RAM (need 4+ cores, 16+ GB)';
    document.getElementById('compat-cpu-dot').className = 'compat-dot ' + (cpuOk ? 'compat-ok' : 'compat-fail');
    dom.compatBox.classList.remove('hidden');
}

async function downloadNano(langs) {
    openModal('Downloading model...', 'This may take several minutes. You can keep this tab open.');
    dom.setupProgress.classList.remove('hidden');
    setStatus('downloading', 'Downloading...');

    try {
        const session = await LanguageModel.create({
            ...modelOptions(langs),
            monitor: function (monitor) {
                monitor.addEventListener('downloadprogress', function (event) {
                    const pct = Math.round(event.loaded * 100);
                    dom.progressFill.style.width = pct + '%';
                    dom.progressText.textContent = pct + '%';
                    setStatus('downloading', 'Downloading ' + pct + '%');
                });
            },
        });

        session.destroy();
        await prepareModel(langs);
    } catch (err) {
        showLangAndDownload();
        dom.setupError.classList.remove('hidden');
        dom.setupErrorMsg.textContent = 'Download failed: ' + err.message;
    }
}

async function prepareModel(langs) {
    state.sessionCreateParams = modelOptions(langs);

    if (!isEdge) {
        const withImages = {
            ...state.sessionCreateParams,
            expectedInputs: [...state.sessionCreateParams.expectedInputs, { type: 'image' }],
        };
        const imageAvail = await LanguageModel.availability(withImages).catch(() => 'unavailable');
        state.supportsImages = imageAvail === 'available';
        if (state.supportsImages) state.sessionCreateParams = withImages;
    }

    state.modelReady = true;
    setStatus('ready', modelName + ' ready');
    closeModal();
    updateSendBtn(state);
}

/* returns the live session of a chat, unless the settings it was created with changed */
export function getChatSession(chatId) {
    const current = state.sessions[chatId];
    const { systemPrompt, samplingMode } = loadSettings();
    const upToDate = current && current.systemPrompt === systemPrompt && current.samplingMode === samplingMode;
    return upToDate ? current.session : null;
}

export async function createChatSession(chatId) {
    // each session keeps its context in memory and can be rebuilt from the saved chat, so only one stays alive
    Object.keys(state.sessions).forEach(destroyChatSession);

    const { systemPrompt, samplingMode } = loadSettings();
    const session = await LanguageModel.create({
        ...state.sessionCreateParams,
        samplingMode, // browsers without it ignore the option
        initialPrompts: [{ role: 'system', content: systemPrompt }],
    });
    state.sessions[chatId] = { session, systemPrompt, samplingMode };
    return session;
}

export function destroyChatSession(chatId) {
    const current = state.sessions[chatId];
    if (current) {
        current.session.destroy();
        delete state.sessions[chatId];
    }
}
