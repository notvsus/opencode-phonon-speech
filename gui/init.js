const plugin = require("@opencode/plugin")
const ui = require("@opencode/ui")

const voices = [
  ["Default", "Built-in voice"],
  ["Harper", "American, friendly"],
  ["Zoey", "American, playful"],
  ["Juniper", "American, cheerful"],
  ["Everly", "American, relaxed"],
  ["Hadley", "American, kind"],
  ["Delia", "American, grounded"],
  ["Marlowe", "American, warm"],
  ["Brooklyn", "American, warm"],
  ["Easton", "American, punchy"],
  ["Micah", "American, energetic"],
  ["Trevor", "American, resonant"],
  ["Russell", "American, energetic"],
  ["Preston", "American, focused"],
  ["Miles", "American, resonant"],
  ["Sterling", "American, theatrical"],
  ["Maeve", "British, attentive"],
  ["Freya", "British, confident"],
  ["Pippa", "British, upbeat"],
  ["Elodie-Rose", "British, enthusiastic"],
  ["Imogen", "British, friendly"],
  ["Lottie", "British, direct"],
  ["Bryony", "British, relaxed"],
  ["Tilly", "British, welcoming"],
  ["Reuben", "British, upbeat"],
  ["Alfie", "British, punchy"],
  ["Hugh", "British, soft"],
  ["Edwin", "British, firm"],
  ["Spencer", "British, patient"],
  ["Toby", "British, attentive"],
  ["Teddy", "British, direct"],
  ["Master Aldric", "Character: wizard"],
  ["Captain Silas Blackwater", "Character: pirate"],
  ["Fairy Godmother", "Character: grandmotherly"],
  ["The Snow Queen", "Character: regal"],
  ["Azgorath", "Character: demon"],
  ["Vyrmathrax the Ancient", "Character: dragon"],
  ["Old Mortlake", "Character: gravedigger"],
  ["Sir Bramwell", "Character: knight"],
  ["Fennick the Young Elf", "Character: elf"],
  ["Grub the Ogre", "Character: ogre"],
  ["Morwenna of the Deep", "Character: low alto"],
  ["The Thing Under the Stairs", "Character: monster"],
]

module.exports = plugin.defineWindow((ctx) => {
  const Sessions = ctx.GetService("Sessions")
  const Server = ctx.GetService("Server")
  const Toast = ctx.GetService("Toast")
  const Popover = ctx.GetService("Popover")
  const changed = ctx.CreateSignal()
  let target = null
  let state = { ready: false, enabled: false, voice: "Miles", speaking: false, queued: 0, error: "" }
  let request = 0
  let changing = false
  let disposed = false
  let reportedError = ""
  const clientID = "window-" + Date.now() + "-" + Math.random().toString(36).slice(2)

  function matches(left, right) {
    return left != null && right != null && left.sessionId === right.sessionId &&
      left.serverId === right.serverId && left.directory === right.directory
  }

  function sessionTarget(session) {
    if (!session || !session.id || !session.directory) return null
    return { sessionId: session.id, directory: session.directory, serverId: session.serverId }
  }

  function isCurrent(candidate) {
    return !disposed && matches(target, candidate) && matches(sessionTarget(Sessions.Routed()), candidate)
  }

  function payload(value, key) {
    if (!value || typeof value !== "object") return null
    if (value[key] !== undefined) return value
    if (value.data && typeof value.data === "object") return value.data
    return null
  }

  function update(output) {
    if (!output || typeof output.enabled !== "boolean" || typeof output.voice !== "string") return
    state = {
      ready: true,
      enabled: output.enabled,
      voice: output.voice,
      speaking: Boolean(output.speaking),
      queued: Number(output.queued) || 0,
      error: typeof output.error === "string" ? output.error : "",
    }
    changed.Fire()
    if (state.error && state.error !== reportedError) {
      reportedError = state.error
      Toast.Error("Phonon speech failed", state.error)
    } else if (!state.error) {
      reportedError = ""
    }
  }

  async function call(candidate, method, input) {
    const response = await Server.RpcAsync("phonon", method, input, {
      server: candidate.serverId,
      directory: candidate.directory,
    })
    if (!response || !response.ok || !response.json) throw new Error("Phonon server plugin is unavailable")
    const body = response.json
    const output = body.output ?? body.data?.output ?? body.data ?? body
    if (!output || typeof output.enabled !== "boolean" || typeof output.voice !== "string") {
      throw new Error("Unexpected Phonon server response")
    }
    return output
  }

  function load(candidate) {
    const attempt = ++request
    state = { ready: false, enabled: false, voice: "Miles", speaking: false, queued: 0, error: "" }
    changed.Fire()
    if (!candidate || !Server.IsLocal()) return
    task.spawn(async () => {
      try {
        await call(candidate, "watch", { clientID, sessionID: candidate.sessionId })
        const output = await call(candidate, "get", {})
        if (attempt === request && isCurrent(candidate)) update(output)
      } catch (_) {
        if (attempt !== request || !isCurrent(candidate)) return
        state.error = "Phonon server plugin is unavailable"
        changed.Fire()
      }
    })
  }

  function attach(session) {
    const next = sessionTarget(session)
    if (matches(target, next) || (target === null && next === null)) return
    const previous = target
    const wasSpeaking = state.speaking
    target = next
    changing = false
    if (previous && wasSpeaking) task.spawn(() => call(previous, "stop", {}).catch(() => {}))
    if (previous && !next) task.spawn(() => call(previous, "unwatch", { clientID }).catch(() => {}))
    load(next)
  }

  function toggle() {
    const candidate = target
    if (!candidate || !isCurrent(candidate)) return
    if (!state.ready) {
      load(candidate)
      return
    }
    if (changing) return
    changing = true
    const enabled = !state.enabled
    task.spawn(async () => {
      try {
        const output = await call(candidate, "setEnabled", { enabled })
        if (isCurrent(candidate)) update(output)
      } catch (_) {
        if (isCurrent(candidate)) Toast.Error("Phonon speech", "Could not change the speech setting.")
      } finally {
        if (isCurrent(candidate)) changing = false
      }
    })
  }

  function chooseVoice(voice) {
    const candidate = target
    if (!candidate || !isCurrent(candidate) || !state.ready || changing) return
    changing = true
    task.spawn(async () => {
      try {
        const output = await call(candidate, "setVoice", { voice })
        if (!isCurrent(candidate)) return
        update(output)
        if (output.enabled) await call(candidate, "preview", {})
      } catch (_) {
        if (isCurrent(candidate)) Toast.Error("Phonon speech", "Could not select that voice.")
      } finally {
        if (isCurrent(candidate)) changing = false
      }
    })
  }

  Sessions.RoutedChanged.Connect(attach)
  if (Server.Connected) Server.Connected.Connect((connected) => {
    if (connected && target) load(target)
  })
  ctx.Disposing.Connect(() => {
    disposed = true
    if (target) task.spawn(() => call(target, "unwatch", { clientID }).catch(() => {}))
  })
  attach(Sessions.Routed())

  Server.OnEvent("rpc.phonon.state").Connect((event) => {
    if (!target || !isCurrent(target) || event.serverId !== target.serverId) return
    if (event.directory && event.directory !== target.directory) return
    const next = payload(event.data, "enabled")
    if (next) update(next)
  })

  // Only the visible session's assistant-text event is submitted for speech.
  // Reasoning, tool events and messages from other sessions never enter the queue.
  Server.OnEvent("session.text.ended").Connect((event) => {
    const candidate = target
    if (event.type !== "session.text.ended" || !candidate || !isCurrent(candidate) || !state.ready || !state.enabled) return
    if (event.serverId !== candidate.serverId || (event.directory && event.directory !== candidate.directory)) return
    const part = payload(event.data, "sessionID")
    if (!part || part.sessionID !== candidate.sessionId || typeof part.text !== "string" ||
      typeof part.assistantMessageID !== "string" || !Number.isInteger(part.ordinal)) return
    task.spawn(async () => {
      try {
        await call(candidate, "enqueue", {
          sessionID: part.sessionID,
          messageID: part.assistantMessageID,
          ordinal: part.ordinal,
          text: part.text.slice(0, 32768),
        })
      } catch (_) {
        if (isCurrent(candidate)) Toast.Error("Phonon speech", "Could not queue speech.")
      }
    })
  })

  ctx.AddComposerPill({
    id: "silence",
    order: 10,
    show(props) {
      if (!target || props.sessionId !== target.sessionId) return null
      return {
        label: !state.ready ? "Speech unavailable" : state.enabled ? "Speech on" : "Speech off",
        icon: state.enabled && state.ready ? "speech-on" : "speech-off",
        tone: state.enabled && state.ready ? "accent" : undefined,
        title: !state.ready ? "Reconnect Phonon speech" : state.enabled ? "Silence spoken replies" : "Enable spoken replies",
      }
    },
    run: toggle,
  })

  ctx.AddComposerPill({
    id: "voice",
    order: 11,
    show(props) {
      if (!target || props.sessionId !== target.sessionId || !state.ready) return null
      return {
        label: "Voice: " + state.voice,
        icon: "voice",
        title: "Choose a Phonon voice",
      }
    },
    renderMenu(view, props) {
      return view.Memo("phonon-voice-menu-" + props.sessionId, changed.Version(), () => {
        if (!target || props.sessionId !== target.sessionId || !state.ready) return null
        const rows = voices.map(([voice, detail]) => ui.row({
          key: "phonon-voice-" + voice.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
          w: "full",
          h: 32,
          px: 8,
          gap: 8,
          align: "center",
          hover: "surface-2",
          radius: 6,
          role: "button",
          focusable: true,
          label: voice + ", " + detail + (voice === state.voice ? ", selected" : ""),
          onPress: () => {
            Popover.Close()
            chooseVoice(voice)
          },
        }, [
          ui.text(voice, { size: 13, color: "text-base", shrink: true }),
          ui.spacer(),
          ui.text(voice === state.voice ? "Selected" : detail, { size: 11, color: "text-weak", shrink: true }),
        ]))
        return ui.col({ key: "phonon-voice-menu", w: "full", px: 8, py: 8, gap: 6 }, [
          ui.text("Choose a voice", { size: 12, color: "text-weak" }),
          ui.col({ key: "phonon-voice-list", w: "full", maxH: 320, scrollY: true }, rows),
        ])
      })
    },
  })

  ctx.AddCommand({
    id: "toggle",
    title: "Toggle spoken replies",
    section: "session",
    requiresSession: true,
    slash: { name: "speech" },
    run: toggle,
  })

  ctx.AddCommand({
    id: "stop",
    title: "Stop current speech",
    section: "session",
    requiresSession: true,
    slash: { name: "speech-stop" },
    run() {
      const candidate = target
      if (!candidate || !isCurrent(candidate)) return
      task.spawn(async () => {
        try {
          const output = await call(candidate, "stop", {})
          if (isCurrent(candidate)) update(output)
        } catch (_) {
          if (isCurrent(candidate)) Toast.Error("Phonon speech", "Could not stop speech.")
        }
      })
    },
  })
})
