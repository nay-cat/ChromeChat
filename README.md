<img src="icons/icon.svg" width="118" alt="">&nbsp;&nbsp;<img src="icons/readme/title.svg" width="470" alt="ChromeChat">

Chat with the AI model that comes inside your browser. No server, no API key, and it works offline.

**[Open ChromeChat](https://nay-cat.github.io/ChromeChat/)**

<img src="icons/readme/chat.png" width="49%" alt="The start screen of ChromeChat">&nbsp;<img src="icons/readme/settings.png" width="49%" alt="The settings of ChromeChat, with the creativity selector">

### <img src="icons/readme/use.svg" height="42" alt="Use">

The first time, choose your languages and download the model, about 4 GB. All websites share it, so you may already have it. After that it works without internet.

- **Attach** images, PDFs, text and code, up to 5 files per message. Images only work in Chrome.
- **Export** saves a chat with its files as `.crchat`, **import** opens it again.
- **Settings** changes the names, the system prompt and how creative the answers are.

Chats and files stay in your browser. When its storage fills up, the oldest chats are deleted.

### <img src="icons/readme/browsers.svg" height="42" alt="Browsers">

- **Chrome 148** or newer, with Gemini Nano. Nothing to enable. Needs 22 GB free, and more than 4 GB of VRAM or 16 GB of RAM with 4 cores.
- **Edge 158** or newer, with Aion Instruct. Nothing to enable. Needs 20 GB free and 3 GB of VRAM.

On Windows 10 and 11, macOS 13 and Linux, not on phones. Firefox, Safari, Opera and Brave have no model that websites can use.

If the model does not load, `chrome://on-device-internals` or `edge://on-device-internals` says why. If it looks like a bug, [open an issue](https://github.com/nay-cat/ChromeChat/issues).

### <img src="icons/readme/prompt-api.svg" height="42" alt="Prompt API">

ChromeChat is also for testing what is new in the Prompt API, what websites use to talk to the model of the browser. The site is registered in the origin trials of Google and Microsoft, so here you can use things before they reach everyone:

- **Creativity**, the new `samplingMode` option, in Chrome and Edge.
- **The whole API in Edge**, where other websites still need a flag.

To know more, read the docs of [Chrome](https://developer.chrome.com/docs/ai/prompt-api), [Edge](https://learn.microsoft.com/en-us/microsoft-edge/web-platform/prompt-api) and [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Prompt_API), or the [spec](https://webmachinelearning.github.io/prompt-api/) and [how it is designed](https://github.com/webmachinelearning/prompt-api).

Imagine using this so your data does not go to online servers, and then remembering that you are using Google Chrome.
