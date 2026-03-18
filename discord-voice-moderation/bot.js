require("dotenv").config();

const { Client, GatewayIntentBits } = require("discord.js");
const { joinVoiceChannel, VoiceConnectionStatus } = require("@discordjs/voice");
const prism = require("prism-media");
const fs = require("fs");
const { spawn } = require("child_process");

const TOKEN = process.env.TOKEN;
const TARGET = "Place your annoying friend's username here";

const CHUNK_DURATION_MS = 7000;
const OVERLAP_MS = 1500;

const banned = [
  "Place your banned words here",
];

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMembers,
  ],
});

const activeConnections = new Map();

client.once("ready", () => {
  console.log("Bot ready:", client.user.tag);
  console.log("Watching for user:", TARGET);
});

client.on("voiceStateUpdate", async (oldState, newState) => {
  const member = newState.member;

  console.log("voiceStateUpdate:", member?.user?.username, "| channel:", newState.channelId);

  if (!member || member.user.username !== TARGET) return;

  if (!newState.channelId) {
    if (activeConnections.has(member.id)) {
      activeConnections.get(member.id).destroy();
      activeConnections.delete(member.id);
      console.log("Disconnected from voice");
    }
    return;
  }

  if (activeConnections.has(member.id)) return;

  console.log(`🎙️ ${TARGET} joined voice, connecting...`);

  const connection = joinVoiceChannel({
    channelId: newState.channelId,
    guildId: newState.guild.id,
    adapterCreator: newState.guild.voiceAdapterCreator,
    selfDeaf: false,
  });

  activeConnections.set(member.id, connection);

  connection.on(VoiceConnectionStatus.Ready, () => {
    console.log("Connection ready, starting to listen...");
    listenLoop(connection, member);
  });

  connection.on(VoiceConnectionStatus.Disconnected, () => {
    activeConnections.delete(member.id);
    console.log("Connection lost");
  });
});

function listenLoop(connection, member) {
  const receiver = connection.receiver;
  let chunkIndex = 0;

  const recordChunk = () => {
    if (!activeConnections.has(member.id)) return;

    const id = chunkIndex++;
    const pcmFile = `audio_${member.id}_${id}.pcm`;
    const wavFile = `audio_${member.id}_${id}.wav`;

    console.log(`[chunk ${id}] Started recording...`);

    const audio = receiver.subscribe(member.id, { end: { behavior: "manual" } });
    const decoder = new prism.opus.Decoder({ frameSize: 960, channels: 2, rate: 48000 });
    const fileStream = fs.createWriteStream(pcmFile);

    audio.on("error", (e) => console.error(`[chunk ${id}] audio error:`, e.message));
    decoder.on("error", (e) => console.error(`[chunk ${id}] decoder error:`, e.message));
    fileStream.on("error", (e) => console.error(`[chunk ${id}] fileStream error:`, e.message));

    audio.on("data", (d) => process.stdout.write(`\r[chunk ${id}] ${d.length} bytes`));

    audio.pipe(decoder).pipe(fileStream);

    setTimeout(() => recordChunk(), CHUNK_DURATION_MS - OVERLAP_MS);

    setTimeout(() => {
      audio.destroy();

      fileStream.once("finish", () => {
        console.log(`\n[chunk ${id}] File written, running ffmpeg...`);
        runFfmpeg(pcmFile, wavFile, id, member);
      });

      fileStream.end();

    }, CHUNK_DURATION_MS);
  };

  recordChunk();
}

function runFfmpeg(pcmFile, wavFile, id, member) {
  const ffmpeg = spawn("ffmpeg", [
    "-y",
    "-f", "s16le",
    "-ar", "48000",
    "-ac", "2",
    "-i", pcmFile,
    "-ar", "16000",
    "-ac", "1",
    wavFile,
  ]);

  ffmpeg.on("error", (e) => console.error(`[chunk ${id}] ffmpeg spawn error:`, e.message));
  ffmpeg.stderr.on("data", () => {});

  ffmpeg.on("close", (code) => {
    if (code !== 0) {
      console.error(`[chunk ${id}] ffmpeg failed with code ${code}`);
      cleanup(pcmFile, wavFile);
      return;
    }

    console.log(`[chunk ${id}] Running whisper...`);
    runWhisper(wavFile, pcmFile, id, member);
  });
}

function runWhisper(wavFile, pcmFile, id, member) {
  const whisper = spawn("whisper-cli", [
    "-m", "./model/ggml-small.bin",
    "-f", wavFile,
    "-l", "auto",
  ]);

  whisper.on("error", (e) => {
    console.error(`[chunk ${id}] whisper spawn error:`, e.message);
    console.error(`Try: which whisper-cli  или  which whisper`);
    cleanup(pcmFile, wavFile);
  });

  let output = "";

  whisper.stdout.on("data", (d) => {
    const t = d.toString();
    output += t;
    console.log(`[chunk ${id}] stdout:`, t.trim());
  });

  whisper.stderr.on("data", (d) => {
    const t = d.toString();
    output += t;
    console.log(`[chunk ${id}] stderr:`, t.trim());
  });

  whisper.on("close", async (code) => {
    console.log(`[chunk ${id}] whisper done, code: ${code}`);
    console.log(`[chunk ${id}] Full text: "${output.trim()}"`);

    const text = output.toLowerCase().trim();

    for (const word of banned) {
      if (text.includes(word)) {
        console.log(`Banned word "${word}" detected! Muting...`);
        try {
          await member.voice.setMute(true, "Banned word detected");
          setTimeout(() => member.voice.setMute(false).catch(console.error), 10000);
        } catch (e) {
          console.error("Mute failed:", e.message);
        }
        break;
      }
    }

    cleanup(pcmFile, wavFile);
  });
}

function cleanup(pcmFile, wavFile) {
  fs.unlink(pcmFile, () => {});
  fs.unlink(wavFile, () => {});
}

client.login(TOKEN);