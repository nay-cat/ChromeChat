/* shared utility functions used across multiple modules */

import { loadBlob, saveBlob } from './db.js';

export function getLocalStorageSize() {
    try {
        const used = new Blob(Object.values(localStorage)).size;
        return {
            kb: (used / 1024).toFixed(1),
            pct: ((used / (5 * 1024 * 1024)) * 100).toFixed(1),
        };
    } catch {
        return null;
    }
}

export function getGpuName() {
    try {
        const gl = document.createElement('canvas').getContext('webgl');
        const ext = gl && gl.getExtension('WEBGL_debug_renderer_info');
        return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null;
    } catch (err) {
        console.warn('WebGL GPU info unavailable:', err.message);
        return null;
    }
}

export async function rehydrateBlobsForDisplay(msg) {
    const hasBlobs = msg.attachments && msg.attachments.some(function (a) {
        return a.blobKey;
    });

    if (!hasBlobs) return msg;

    const attachments = await Promise.all(msg.attachments.map(async function (att) {
        if (att.blobKey) {
            const dataUrl = await loadBlob(att.blobKey);
            return Object.assign({}, att, { dataUrl });
        }
        return att;
    }));

    return Object.assign({}, msg, { attachments });
}

export async function rehydrateBlobsForExport(messages) {
    return Promise.all(messages.map(async function (msg) {
        const hasBlobs = msg.attachments && msg.attachments.some(function (a) {
            return a.blobKey;
        });

        if (!hasBlobs) return msg;

        const attachments = await Promise.all(msg.attachments.map(async function (att) {
            if (!att.blobKey) return att;

            const data = await loadBlob(att.blobKey);
            const copy = Object.assign({}, att);
            delete copy.blobKey;
            copy[att.type === 'image' ? 'dataUrl' : 'textContent'] = data;
            return copy;
        }));

        return Object.assign({}, msg, { attachments });
    }));
}

export async function storeBlobsFromImport(messages) {
    return Promise.all(messages.map(async function (msg) {
        if (!msg.attachments) return msg;

        const attachments = await Promise.all(msg.attachments.map(async function (att) {
            const data = att.dataUrl || att.textContent;
            if (!data) return att;

            // a new key, otherwise deleting this copy would delete the files of the original chat
            const blobKey = crypto.randomUUID();
            await saveBlob(blobKey, data);
            return { name: att.name, type: att.type, blobKey };
        }));

        return Object.assign({}, msg, { attachments });
    }));
}
