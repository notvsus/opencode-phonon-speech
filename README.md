# Phonon Speech for OpenCode

Speak assistant replies with local [Phonon](https://huggingface.co/gradium/phonon-31m-en) voices in OpenCode Desktop and the terminal UI.

The plugin speaks completed assistant text only—not reasoning, tool output, or messages from other sessions. Code blocks are replaced with “Code block,” and very long replies are shortened for speech. Audio is synthesized locally with [ptts](https://github.com/gradium-ai/xn-ptts); the first use of a model or voice may download it from Hugging Face.

## Features

- Desktop composer controls for speech and voice selection
- Terminal footer control, voice picker, and keyboard shortcuts
- More than 30 built-in and character voices
- Persistent speech and voice settings
- Queue and playback controls
- No cloud speech service or API key required

## Requirements

- OpenCode V2
- Linux for the included playback configuration
- `ptts` 0.9.0 or later on `PATH`
- `paplay` on `PATH` (usually provided by PulseAudio or PipeWire)

## Install

Clone the plugin into OpenCode's global plugin directory:

```sh
git clone https://github.com/notvsus/opencode-phonon-speech.git ~/.config/opencode/plugins/phonon-speech
```

Add it to `~/.config/opencode/opencode.json`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["./plugins/phonon-speech"]
}
```

Keep any plugins and settings you already have. OpenCode loads configuration changes automatically.

On Desktop, approve **Phonon Speech** when the trust prompt appears. The plugin requests `server-rpc` so its desktop controls can call the local speech server. Use **Speech on/off** above the composer and **Voice** to choose a voice.

If Desktop was already running when the plugin was first installed, reopen it once to load the GUI part.

## Controls

### Desktop

- **Speech on/off** pill or `/speech`: toggle spoken replies
- **Voice** pill: select and preview a voice
- `/speech-stop`: stop current playback without disabling future replies

Speech is visible only for the current session on the local server.

### Terminal

- `Ctrl+Alt+S` or `/speech`: toggle spoken replies
- `Ctrl+Alt+V`, `/voice`, or `/speech-voice`: select a voice
- `/speech-stop`: stop current playback
- Click the speaker in the prompt footer to toggle speech

Speech starts on by default for new installations. Your on/off choice persists across restarts. The server watches the visible session and automatically restores that watch after a server reconnect.

## Configuration

The plugin accepts these optional settings in its OpenCode plugin entry:

```jsonc
{
  "plugins": [
    {
      "package": "./plugins/phonon-speech",
      "options": {
        "ptts": "ptts",
        "player": "paplay",
        "threads": 4
      }
    }
  ]
}
```

Use absolute executable paths if OpenCode's background service has a different `PATH`. The defaults use Phonon 31m English with Q8 quantization and four CPU threads.

## Update

```sh
git -C ~/.config/opencode/plugins/phonon-speech pull
```

OpenCode may ask you to approve the plugin again when its files change.

## How it works

The server plugin cleans assistant text, runs `ptts`, and plays the resulting WAV with `paplay`. The Desktop and TUI parts submit only completed assistant text from the visible session. Temporary WAV files are deleted after playback. Settings are stored by OpenCode's plugin storage.

Phonon models, voices, and `ptts` are separate projects with their own licenses. This repository contains only the OpenCode integration.

## License

[MIT](LICENSE)
