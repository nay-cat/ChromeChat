/* collects the user message, calls the gemini nano session, renders the response as markdown, then saves it */

import { state } from './state.js';
import { dom } from './dom.js';
import { truncate, scrollToBottom, updateSendBtn, showChat, autoResize, updateStorageDisclaimer } from './ui.js';
import { createChat, getActiveChat, saveChats } from './chat.js';
import { appendMessageDOM, appendStreamingMessage, makeCopyButton, renderMessages } from './render.js';
import { clearAttachments } from './files.js';
import { saveBlob, loadBlob } from './db.js';
import { getChatSession, createChatSession, destroyChatSession, modelName } from './model.js';

export async function sendMessage() {
    if (state.isGenerating || !state.modelReady) return;

    const text = dom.messageInput.value.trim();
    const files = [...state.pendingFiles];

    if (!text && !files.length) return;

    // set before the first await, otherwise a second enter sends the same message again
    state.isGenerating = true;
    updateSendBtn(state);

    try {
        await sendAndStream(text, files);
    } finally {
        state.isGenerating = false;
        updateSendBtn(state);
        scrollToBottom();
    }
}

async function sendAndStream(text, files) {
    if (!state.activeChatId) {
        createChat(text || 'Attachments');
        dom.messages.innerHTML = '';
    }

    showChat();

    const chat = getActiveChat();

    if (chat.messages.length === 0 && text) {
        chat.title = truncate(text, 40);
    }

    const messageId = Date.now().toString();
    const attachments = await buildAttachments(files, messageId);

    const userMessage = {
        id: messageId,
        role: 'user',
        content: text,
        attachments: attachments,
    };

    const userMessageWithBlobs = Object.assign({}, userMessage, {
        attachments: attachments.map(function (att, index) {
            if (att.blobKey) {
                return Object.assign({}, att, { dataUrl: files[index].dataUrl });
            }
            return att;
        }),
    });

    chat.messages.push(userMessage);
    saveChats();
    appendMessageDOM(userMessageWithBlobs);
    scrollToBottom();

    dom.messageInput.value = '';
    autoResize();
    clearAttachments();

    const aiMessage = {
        id: (Date.now() + 1).toString(),
        role: 'ai',
        content: '',
        attachments: [],
    };

    chat.messages.push(aiMessage);

    const textEl = appendStreamingMessage('ai');

    const hasPdf = userMessage.attachments && userMessage.attachments.some(function (a) {
        return a.name && a.name.toLowerCase().endsWith('.pdf');
    });

    const dinoIndicator = document.createElement('img');
    dinoIndicator.src = './icons/dinosaur.svg';
    dinoIndicator.className = 'dino-typing';
    dinoIndicator.alt = '';

    if (hasPdf) {
        const analyzingLabel = document.createElement('span');
        analyzingLabel.className = 'analyzing-label';
        analyzingLabel.textContent = 'Analyzing document...';
        textEl.appendChild(analyzingLabel);
        textEl.appendChild(dinoIndicator);
    } else {
        textEl.appendChild(dinoIndicator);
    }

    scrollToBottom();

    try {
        let session = getChatSession(chat.id);
        if (!session) {
            session = await createChatSession(chat.id);
            await restoreHistory(session, chat.messages.slice(0, -2));
        }

        session.oncontextoverflow = function () {
            const label = textEl.querySelector('.analyzing-label');
            if (label) label.textContent = 'Context full, forgetting the oldest messages...';
        };

        const promptContent = await buildPromptContent(userMessage);
        const stream = session.promptStreaming([{ role: 'user', content: promptContent }]);
        let accumulated = '';

        for await (const delta of stream) {
            accumulated += delta;

            const label = textEl.querySelector('.analyzing-label');
            if (label) label.remove();

            textEl.insertBefore(document.createTextNode(delta), dinoIndicator);
            scrollToBottom();
        }

        aiMessage.content = accumulated;
        saveChats();
        updateStorageDisclaimer();

        dinoIndicator.remove();
        textEl.style.opacity = '0';
        textEl.innerHTML = DOMPurify.sanitize(marked.parse(accumulated), { ADD_ATTR: ['class'] });

        requestAnimationFrame(function () {
            textEl.style.transition = 'opacity 0.15s';
            textEl.style.opacity = '1';
            textEl.parentNode.appendChild(makeCopyButton(accumulated));
            scrollToBottom();
        });
    } catch (err) {
        dinoIndicator.remove();

        let errorMessage;
        if (err.name === 'QuotaExceededError' || err.message.toLowerCase().includes('too large')) {
            errorMessage = 'The attached content is too large for ' + modelName + '\'s context window. Try a shorter document or paste only the relevant section.';
        } else {
            errorMessage = 'Error: ' + err.message;
            destroyChatSession(chat.id); // it may be dead, the next message rebuilds it
        }

        textEl.textContent = errorMessage;
        aiMessage.content = textEl.textContent;
        aiMessage.error = true;
        saveChats();
        updateStorageDisclaimer();
    }

    // the user left this chat and came back while it was generating
    if (!textEl.isConnected && state.activeChatId === chat.id) renderMessages();
}

/* replays the saved chat into a new session, newest messages first until half of the context is used */
async function restoreHistory(session, messages) {
    const history = [];
    let used = 0;

    try {
        for (let i = messages.length - 1; i >= 0; i--) {
            if (messages[i].error) {
                i--; // skip the question that failed too
                continue;
            }

            const content = await buildPromptContent(messages[i]);
            if (!content.length) continue;

            const prompt = { role: messages[i].role === 'user' ? 'user' : 'assistant', content };
            used += await session.measureContextUsage([prompt]);
            if (used > session.contextWindow / 2) break;
            history.unshift(prompt);
        }

        // not initialPrompts, those are never evicted when the context fills up
        for (const prompt of history) {
            await session.append([prompt]);
        }
    } catch (err) {
        console.warn('Could not restore the chat history:', err.message);
    }
}

async function buildAttachments(files, messageId) {
    const attachments = [];

    for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const blobKey = messageId + '_' + i;
        await saveBlob(blobKey, file.type === 'image' ? file.dataUrl : file.textContent);
        attachments.push({ name: file.name, type: file.type, blobKey });
    }

    return attachments;
}

async function buildPromptContent(userMessage) {
    const parts = [];

    if (userMessage.content) {
        parts.push({ type: 'text', value: userMessage.content });
    }

    if (userMessage.attachments) {
        for (const att of userMessage.attachments) {
            // older chats keep the file inline instead of in indexeddb
            const data = att.blobKey ? await loadBlob(att.blobKey) : att.dataUrl || att.textContent;

            if (att.type === 'image' && !state.supportsImages) {
                parts.push({ type: 'text', value: '[Attached image: ' + att.name + ']' });
            } else if (att.type === 'image' && data) {
                parts.push({ type: 'image', value: await (await fetch(data)).blob() });
            } else if (data) {
                parts.push({ type: 'text', value: '[Attached file: ' + att.name + ']\n' + data });
            }
        }
    }

    if (parts.length === 1 && parts[0].type === 'text') {
        return parts[0].value;
    }

    return parts;
}
