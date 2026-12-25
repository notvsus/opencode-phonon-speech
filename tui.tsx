import { Plugin } from "@opencode/plugin/tui"
import { createSignal } from "solid-js"
import { Phonon } from "./rpc.js"

const voices = [
  ["Default", "Built-in voice"],
  ["Harper", "US female · modern, confident, friendly"],
  ["Zoey", "US female · playful, upbeat"],
  ["Juniper", "US female · cheerful, personable"],
  ["Everly", "US female · soft, relaxed"],
  ["Hadley", "US female · settled, kind"],
  ["Delia", "US female · low, grounded"],
  ["Marlowe", "US female · bubbly, warm"],
  ["Brooklyn", "US female · warm, effusive"],
  ["Easton", "US male · punchy, close"],
  ["Micah", "US male · buoyant, energetic"],
  ["Trevor", "US male · resonant mid-low"],
  ["Russell", "US male · high energy"],
  ["Preston", "US male · trim, focused"],
  ["Miles", "US male · resonant, decisive"],
  ["Sterling", "US male · warm, theatrical"],
  ["Maeve", "UK female · sparky, attentive"],
  ["Freya", "UK female · glossy, confident"],
  ["Pippa", "UK female · confident, upbeat"],
  ["Elodie-Rose", "UK female · sharp, enthusiastic"],
  ["Imogen", "UK female · bubbly, friendly"],
  ["Lottie", "UK female · sparky, direct"],
  ["Bryony", "UK female · rich, relaxed"],
  ["Tilly", "UK female · bright, welcoming"],
  ["Reuben", "UK male · confident, upbeat"],
  ["Alfie", "UK male · punchy, forward"],
  ["Hugh", "UK male · soft, airy"],
  ["Edwin", "UK male · efficient, firm"],
  ["Spencer", "UK male · light, patient"],
  ["Toby", "UK male · sparky, attentive"],
  ["Teddy", "UK male · sparky, close"],
  ["Master Aldric", "Character · wise old British wizard"],
  ["Captain Silas Blackwater", "Character · old British pirate captain"],
  ["Fairy Godmother", "Character · warm, grandmotherly"],
  ["The Snow Queen", "Character · regal, cold, precise"],
  ["Azgorath", "Character · ancient demon, deep bass"],
  ["Vyrmathrax the Ancient", "Character · ancient dragon"],
  ["Old Mortlake", "Character · elderly gravedigger"],
  ["Sir Bramwell", "Character · pompous English knight"],
  ["Fennick the Young Elf", "Character · curious elf boy"],
  ["Grub the Ogre", "Character · good-natured ogre"],
  ["Morwenna of the Deep", "Character · low, husky alto"],
  ["The Thing Under the Stairs", "Character · quiet monstrous growl"],
].map(([value, description]) => ({ title: value, value, description }))

export default Plugin.define({
  id: "phonon-speech.tui",
  async setup(context) {
    const phonon = context.client.rpc(Phonon)
    const [state, setState] = createSignal(await phonon.get({}))
    const unsubscribe = phonon.events.on("state", (event) => setState(event.data))
    const stopText = context.data.on("session.text.ended", (event) => {
      const route = context.ui.router.current()
      const part = event.data
      if (!state().enabled || route.type !== "session" || route.sessionID !== part.sessionID) return
      void phonon.enqueue({
        sessionID: part.sessionID,
        messageID: part.assistantMessageID,
        ordinal: part.ordinal,
        text: part.text.slice(0, 32768),
      }).catch((error) => console.error("phonon-speech:", error))
    })

    const toggle = async () => {
      const next = await phonon.setEnabled({ enabled: !state().enabled })
      setState(next)
      context.ui.toast.show({
        message: next.enabled ? "Spoken replies enabled · " + next.voice : "Spoken replies silenced",
        variant: "info",
        duration: 1800,
      })
    }
    const select = async () => {
      const voice = await context.ui.dialog.select({
        title: "Phonon voice",
        current: state().voice,
        options: voices,
      })
      if (!voice) return
      setState(await phonon.setVoice({ voice }))
      if (state().enabled) await phonon.preview({})
      context.ui.toast.show({ message: "Voice: " + voice, variant: "success", duration: 1800 })
    }
    const stop = async () => {
      setState(await phonon.stop({}))
      context.ui.toast.show({ message: "Speech stopped", variant: "info", duration: 1200 })
    }

    context.keymap.layer(() => ({
      mode: "global",
      priority: 10,
      commands: [
        {
          id: "phonon.toggle",
          title: state().enabled ? "Silence spoken replies" : "Unsilence spoken replies",
          group: "Phonon",
          bind: "ctrl+alt+s",
          palette: true,
          slash: { name: "speech", aliases: ["speak", "mute"] },
          run: toggle,
        },
        {
          id: "phonon.voice",
          title: "Select speech voice",
          group: "Phonon",
          bind: "ctrl+alt+v",
          palette: true,
          slash: { name: "speech-voice", aliases: ["voice"] },
          run: select,
        },
        {
          id: "phonon.stop",
          title: "Stop current speech",
          group: "Phonon",
          palette: true,
          slash: { name: "speech-stop" },
          run: stop,
        },
      ],
      bindings: ["phonon.toggle", "phonon.voice"],
    }))

    const slot = context.ui.slot({
      append: "prompt.footer.status",
      render: () => (
        <box onMouseDown={() => void toggle()}>
          <text fg={context.theme.text.base}>
            {(state().enabled ? "🔊 " : "🔇 ") + state().voice + (state().queued > 1 ? " (" + state().queued + ")" : "")}
          </text>
        </box>
      ),
    })

    return () => {
      unsubscribe()
      stopText()
      slot()
    }
  },
})
