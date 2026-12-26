import { Rpc } from "@opencode/plugin/rpc"

const state = {
  type: "object",
  properties: {
    enabled: { type: "boolean" },
    voice: { type: "string" },
    speaking: { type: "boolean" },
    queued: { type: "number" },
    error: { type: "string" },
  },
  required: ["enabled", "voice", "speaking", "queued", "error"],
  additionalProperties: false,
}
const empty = { type: "object", additionalProperties: false }

export const Phonon = Rpc.define({
  id: "phonon",
  methods: {
    get: { input: empty, output: state },
    setEnabled: {
      input: {
        type: "object",
        properties: { enabled: { type: "boolean" } },
        required: ["enabled"],
        additionalProperties: false,
      },
      output: state,
    },
    setVoice: {
      input: {
        type: "object",
        properties: { voice: { type: "string", maxLength: 256 } },
        required: ["voice"],
        additionalProperties: false,
      },
      output: state,
    },
    enqueue: {
      input: {
        type: "object",
        properties: {
          sessionID: { type: "string", maxLength: 256 },
          messageID: { type: "string", maxLength: 256 },
          ordinal: { type: "integer", minimum: 0 },
          text: { type: "string", maxLength: 32768 },
        },
        required: ["sessionID", "messageID", "ordinal", "text"],
        additionalProperties: false,
      },
      output: state,
    },
    watch: {
      input: {
        type: "object",
        properties: {
          clientID: { type: "string", maxLength: 256 },
          sessionID: { type: "string", maxLength: 256 },
        },
        required: ["clientID", "sessionID"],
        additionalProperties: false,
      },
      output: state,
    },
    unwatch: {
      input: {
        type: "object",
        properties: { clientID: { type: "string", maxLength: 256 } },
        required: ["clientID"],
        additionalProperties: false,
      },
      output: state,
    },
    preview: { input: empty, output: state },
    stop: { input: empty, output: state },
  },
  events: { state: { schema: state } },
})
