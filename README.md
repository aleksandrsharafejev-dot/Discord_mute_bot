# Voice Word Moderator Bot

## Why I built this

My friend has a habit of saying the annoying meme in voice chat.
After the hundredth time I heard it, I decided to stop
complaining and start coding. This bot joins the voice channel,
listens in real time, and the moment it hears the forbidden
number — it mutes him instantly. No warnings. No mercy.

## How it works

- Joins a Discord voice channel when the target user connects
- Records audio in 7-second chunks with 1.5s overlap
  so no word slips through the cracks
- Converts audio to WAV via ffmpeg
- Runs it through Whisper (local speech recognition)
- If a banned word is detected — the user gets muted for 10 seconds

## Requirements

- Node.js 18+
- ffmpeg (`brew install ffmpeg`)
- whisper-cli (whisper.cpp built locally)
- Whisper model (`ggml-small.bin`)

## Setup

1. Clone the repo
2. Install dependencies:
```bash
   npm install
```
3. Download the Whisper model:
```bash
   mkdir model
   cd model
   curl -L -o ggml-small.bin \
     https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin
   cd ..
```
4. Create a `.env` file:
```
   TOKEN=your_discord_bot_token
   TARGET=target_discord_username
   banned=Place your banned words here
```
5. Enable **Server Members Intent** and **Voice State Intent**
   in the Discord Developer Portal

6. Run the bot:
```bash
   node bot.js
```

## Banned words

The bot detects "words" in multiple languages and formats:
English, Russian, German, and various numeric spellings.
You can customize the list in `bot.js`.

## Stack

- discord.js
- @discordjs/voice
- whisper.cpp (via whisper-cli)
- ffmpeg
- prism-media
