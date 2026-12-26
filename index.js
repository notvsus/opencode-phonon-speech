import { Plugin } from "@opencode/plugin"
import { spawn } from "node:child_process"
import { mkdir, unlink } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { randomUUID } from "node:crypto"
import { Phonon } from "./rpc.js"

const cleanForSpeech = (value) => {
  let text = value
    .replace(/(?:```|~~~)[\s\S]*?(?:```|~~~|$)/g, " Code block. ")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, " link ")
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/[*_~|]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
  const limit = 6000
  if (text.length > limit) {
    const cut = text.slice(0, limit)
    const boundary = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "), cut.lastIndexOf("\n"))
    text = cut.slice(0, boundary > limit * 0.7 ? boundary + 1 : limit).trim() + " The rest of the reply is in the transcript."
  }
  return text
}

export default Plugin.define({
  id: "phonon-speech",
  async setup(ctx) {
    const saved = await ctx.storage.get("settings")
    const settings = {
      enabled: typeof saved?.enabled === "boolean" ? saved.enabled : true,
      voice: typeof saved?.voice === "string" ? saved.voice : "Miles",
    }
    const ptts = typeof ctx.options.ptts === "string" ? ctx.options.ptts : "ptts"
    const player = typeof ctx.options.player === "string" ? ctx.options.player : "paplay"
    const threads = Number.isInteger(ctx.options.threads) ? ctx.options.threads : 4
    const cache = join(tmpdir(), "opencode", "phonon-speech")
    await mkdir(cache, { recursive: true })

    let child
    let epoch = 0
    let pending = 0
    let lastError = ""
    let queue = Promise.resolve()
    let registration
    const seen = new Set()
    const watchers = new Map()
    const controller = new AbortController()

    const snapshot = () => ({ ...settings, speaking: pending > 0, queued: pending, error: lastError })
    const emit = async () => {
      if (registration) await registration.events.emit("state", snapshot()).catch(() => {})
    }
    const save = () => ctx.storage.set("settings", settings)

    const stop = () => {
      epoch++
      pending = 0
      if (child) child.kill("SIGTERM")
      child = undefined
      queue = Promise.resolve()
    }

    const run = (command, args, token) => new Promise((resolve, reject) => {
      if (token !== epoch) return resolve()
      const process = spawn(command, args, { stdio: "ignore" })
      child = process
      process.once("error", (error) => {
        if (child === process) child = undefined
        reject(new Error(command + ": " + (error.code || "could not start")))
      })
      process.once("exit", (code) => {
        if (child === process) child = undefined
        if (code === 0 || token !== epoch) resolve()
        else reject(new Error(command + " exited with code " + code))
      })
    })

    const speak = (input, force = false) => {
      if (!settings.enabled && !force) return
      const text = cleanForSpeech(input)
      if (!text) return
      const token = epoch
      lastError = ""
      pending++
      void emit()
      queue = queue.then(async () => {
        if (token !== epoch) return
        const wav = join(cache, randomUUID() + ".wav")
        try {
          const args = ["--lang", "en", "--quant", "q8", "--threads", String(threads)]
          if (settings.voice !== "Default") args.push("--voice", settings.voice)
          args.push(text, "-o", wav)
          await run(ptts, args, token)
          if (token === epoch) await run(player, [wav], token)
        } finally {
          await unlink(wav).catch(() => {})
        }
      }).catch((error) => {
        if (token !== epoch) return
        lastError = error.message
        console.error("phonon-speech:", error.message)
      }).finally(async () => {
        if (token === epoch) {
          pending = Math.max(0, pending - 1)
          await emit()
        }
      })
    }

    const enqueue = (input) => {
      if (!settings.enabled) return
      const key = JSON.stringify([input.sessionID, input.messageID, input.ordinal])
      if (seen.has(key)) return
      seen.add(key)
      if (seen.size > 2048) seen.delete(seen.values().next().value)
      speak(input.text)
    }

    registration = await ctx.rpc.register(Phonon, {
      get: async () => snapshot(),
      setEnabled: async (input) => {
        settings.enabled = input.enabled
        lastError = ""
        if (!settings.enabled) stop()
        await save()
        await emit()
        return snapshot()
      },
      setVoice: async (input) => {
        const voice = input.voice.trim()
        if (!voice) return snapshot()
        stop()
        lastError = ""
        settings.voice = voice
        await save()
        await emit()
        return snapshot()
      },
      enqueue: async (input) => {
        enqueue(input)
        return snapshot()
      },
      watch: async (input) => {
        watchers.set(input.clientID, input.sessionID)
        return snapshot()
      },
      unwatch: async (input) => {
        watchers.delete(input.clientID)
        return snapshot()
      },
      preview: async () => {
        if (settings.enabled) speak("This is " + settings.voice + ", reading your OpenCode replies.", true)
        return snapshot()
      },
      stop: async () => {
        stop()
        await emit()
        return snapshot()
      },
    })

    void (async () => {
      try {
        for await (const event of ctx.event.subscribe({
          signal: controller.signal,
          types: ["session.text.ended"],
        })) {
          const part = event.data
          if (!settings.enabled || !new Set(watchers.values()).has(part?.sessionID)) continue
          if (typeof part.text !== "string" || typeof part.assistantMessageID !== "string" ||
            !Number.isInteger(part.ordinal)) continue
          enqueue({
            sessionID: part.sessionID,
            messageID: part.assistantMessageID,
            ordinal: part.ordinal,
            text: part.text,
          })
        }
      } catch (error) {
        if (!controller.signal.aborted) console.error("phonon-speech: event stream:", error.message)
      }
    })()

    return () => {
      controller.abort()
      stop()
    }
  },
})
