# Louder-ESP32 HTTP API (esparagus-snapclient)

Reference for the HTTP API of a **Sonocotta Louder-ESP32** (TAS5805M amplifier) running **esparagus-snapclient**, as used by the Beatnik Controller's ESP32 DSP UI. The app shows that UI in the client details of ESP32 Snapcast clients (detected by `host.os: "esp32"` / `host.arch: "xtensa"`).

This document is based on a real device and on the device's own web UI (`index.js`, `settings-ui.js`, `dsp-settings.html`, `eq-settings.html`). The API is not formally documented by the firmware. Each section says how it was verified:

- **Verified:** request and response seen on a real device.
- **From device UI:** taken from the device's web UI source, not called directly.

> **Note:** an earlier spec described the DSP flows at `/api/eq/settings`. On the firmware we tested, that is wrong. DSP flows are at `/capabilities?tab=dsp`, and `/api/eq/settings` is the separate 15-band EQ.

## Contents

- [Basics](#basics)
- [Handling the device carefully](#handling-the-device-carefully)
- [DSP flows](#dsp-flows)
- [15-band equalizer](#15-band-equalizer)
- [Generic parameter endpoints](#generic-parameter-endpoints)
- [Other endpoints](#other-endpoints)
- [How the app uses the API](#how-the-app-uses-the-api)

## Basics

| | |
|---|---|
| Base URL | `http://<device-ip>` (port 80, plain HTTP, LAN only) |
| Auth | None |
| Web UI | `GET /` (tabs: General, DAC, DSP, EQ) |
| Errors | Unknown paths: `404` with `text/html` body `File not found` |

**CORS** (verified). Every response, including `OPTIONS`, sends:

```http
Access-Control-Allow-Origin: *
Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS
Access-Control-Allow-Headers: Content-Type
Access-Control-Max-Age: 86400
```

`OPTIONS` answers `204 No Content`, so the app can call the device directly from the browser or WebView without a proxy.

- Requests without a body, such as `POST /post?...`, are "simple" requests and need no preflight.
- `POST /api/eq/settings` with a JSON body triggers an `OPTIONS` preflight first.

## Handling the device carefully

The ESP32's HTTP server is small. During development it stopped responding twice and needed a power cycle:

1. After `curl -X POST "http://<ip>/post?param=dspFlow&value=5"`. curl sent no body and no `Content-Length`; browsers send `Content-Length: 0`.
2. After a plain `curl GET /api/eq/schema`. The same request from a browser works fine.

The exact cause is unknown. Until it is understood:

- **Send one request at a time.** Never call the device in parallel.
- **Keep writes few.** Debounce sliders, or write only when the user releases the slider (as the device UI does).
- **Prefer a browser over curl** when testing by hand. If you must use curl, send an explicit empty body (`-d ''`).
- **Use short timeouts** (the app uses 5 s) so an unresponsive device fails fast.
- **Expect to power-cycle** the device after a hang. It still answers ping, but HTTP times out.

## DSP flows

A *DSP flow* is a processing chain on the TAS5805M (pass-through, bass boost, crossover, …). Exactly one flow is active, and each flow has its own parameters.

### `GET /capabilities?tab=dsp`

**Verified.** Returns all flows, the active flow, and every parameter's current value.

The `tab` parameter is required. Without it the device returns `400`:

```json
{"error": "Missing 'tab' parameter. Use ?tab=general or ?tab=dsp"}
```

Example response (real device):

```json
{
  "active_flow": 5,
  "flows": [
    {
      "id": "dspfStereo",
      "name": "Stereo Pass-Through",
      "description": "No DSP processing, optional soft volume",
      "enum_value": 0,
      "parameters": []
    },
    {
      "id": "dspfEQBassTreble",
      "name": "Bass & Treble EQ",
      "description": "Simple 2-band equalizer with bass and treble controls",
      "enum_value": 5,
      "parameters": [
        { "key": "fc_1",   "name": "Bass Frequency",   "unit": "Hz", "min": 30,   "max": 500,   "default": 150,  "step": 5,   "current": 150 },
        { "key": "gain_1", "name": "Bass Gain",        "unit": "dB", "min": -15,  "max": 15,    "default": 0,    "step": 1,   "current": 3 },
        { "key": "fc_3",   "name": "Treble Frequency", "unit": "Hz", "min": 2000, "max": 16000, "default": 8000, "step": 100, "current": 8000 },
        { "key": "gain_3", "name": "Treble Gain",      "unit": "dB", "min": -15,  "max": 15,    "default": 0,    "step": 1,   "current": 0 }
      ]
    },
    {
      "id": "dspfBassBoost",
      "name": "Bass Boost",
      "description": "Adjustable bass enhancement",
      "enum_value": 4,
      "parameters": [
        { "key": "fc_1",   "name": "Bass Frequency", "unit": "Hz", "min": 30,  "max": 500, "default": 150, "step": 5, "current": 100 },
        { "key": "gain_1", "name": "Bass Gain",      "unit": "dB", "min": -18, "max": 18,  "default": 9,   "step": 1, "current": 12 }
      ]
    },
    {
      "id": "dspfBiamp",
      "name": "Bi-Amp Crossover",
      "description": "Channel 0: Low-pass, Channel 1: High-pass",
      "enum_value": 1,
      "parameters": [
        { "key": "fc_1",   "name": "Low-Pass Frequency",  "unit": "Hz", "min": 80,  "max": 3000, "default": 500, "step": 10, "current": 200 },
        { "key": "gain_1", "name": "Low-Pass Gain",       "unit": "dB", "min": -15, "max": 15,   "default": 0,   "step": 1,  "current": 0 },
        { "key": "fc_3",   "name": "High-Pass Frequency", "unit": "Hz", "min": 80,  "max": 3000, "default": 500, "step": 10, "current": 200 },
        { "key": "gain_3", "name": "High-Pass Gain",      "unit": "dB", "min": -15, "max": 15,   "default": 0,   "step": 1,  "current": 0 }
      ]
    }
  ]
}
```

#### Fields

| Field | Type | Notes |
|---|---|---|
| `active_flow` | number | The active flow's **`enum_value`**, not its position in `flows`. |
| `flows[].id` | string | Firmware identifier, e.g. `dspfBassBoost`. |
| `flows[].enum_value` | number | Value used by `active_flow` and by `dspFlow` writes. |
| `flows[].parameters[]` | array | Empty for flows with no settings (pass-through). |
| `parameters[].key` | string | Name used for writes (`fc_1`, `gain_1`, …). **The same keys appear in several flows.** |
| `parameters[].min/max/step/default/current` | number | `current` is the stored value for that flow. |
| `parameters[].unit` | string | `Hz` or `dB` so far. |

Find the active flow by `enum_value`:

```ts
const active = settings.flows.find(f => f.enum_value === settings.active_flow);
```

#### Flow enum values

The device UI defines all known values. Only flows listed in `flows` are offered by the device.

| `enum_value` | `id` | Listed by device |
|---|---|---|
| 0 | `dspfStereo` | yes |
| 1 | `dspfBiamp` | yes |
| 2 | `dspf2DOT1` | no |
| 3 | `dspfFunkyHonda` | no |
| 4 | `dspfBassBoost` | yes |
| 5 | `dspfEQBassTreble` | yes |

### Switch the active flow

**Verified** (the device UI does this, and so does the app).

```http
POST /post?param=dspFlow&value=<enum_value>
```

No request body.

### Change a flow parameter

**From device UI. Also used by the app and tested against a mock.**

```http
POST /post?param=<key>&value=<integer>
```

- Applies to the **active** flow only. Keys like `fc_1` exist in several flows, so to change another flow's parameter, switch to that flow first.
- The device UI rounds values (`Math.round`) and debounces each parameter by 300 ms.
- No request body. One parameter per request.

### Reset a flow parameter

**From device UI.** Removes the stored value from NVS, so the parameter falls back to its default:

```http
DELETE /delete?param=<key>
```

The app does not use this. It resets by writing each parameter's `default` value with `/post`.

There is **no "reset all flows" endpoint**. `DELETE /api/eq/settings` from the old spec does not exist on this firmware as far as we know; it was not tested.

## 15-band equalizer

A graphic EQ with 15 bands per channel, preset filters, and per-channel gain. It is independent of the DSP flows.

### `GET /api/eq/schema`

**Verified** (saved from a real device in the browser). Describes every EQ control, grouped for display, including current values.

```json
{
  "groups": [
    {
      "name": "Channel Gain",
      "description": "Per-channel mixer gain control",
      "parameters": [
        { "key": "channel_gain_l", "name": "Channel Gain (L)", "type": "range", "unit": "dB", "min": -24, "max": 24, "step": 1, "default": 0, "current": 0 },
        { "key": "channel_gain_r", "name": "Channel Gain (R)", "type": "range", "unit": "dB", "min": -24, "max": 24, "step": 1, "default": 0, "current": 0 }
      ]
    },
    {
      "name": "EQ Mode",
      "description": "Equalizer operation mode",
      "parameters": [
        { "key": "eq_ui_mode", "name": "EQ UI Mode", "type": "enum", "current": 1,
          "values": [ { "value": 0, "name": "Off" }, { "value": 1, "name": "15-Band" },
                      { "value": 2, "name": "15-Band Bi-Amp" }, { "value": 3, "name": "Presets" } ] }
      ]
    },
    {
      "name": "EQ Presets",
      "description": "Preset profiles for left and right channels",
      "layout": "eq-presets",
      "parameters": [
        { "key": "eq_profile_l", "name": "EQ Preset (L)", "type": "enum", "current": 0,
          "values": [ { "value": 0, "name": "Flat" }, { "value": 1, "name": "LF 60 Hz Cutoff" }, "…" ] },
        { "key": "eq_profile_r", "name": "EQ Preset (R)", "type": "enum", "current": 0, "values": [ "…" ] }
      ]
    },
    {
      "name": "EQ Bands (Left)",
      "description": "15-band parametric equalizer for left channel",
      "layout": "eq-bands",
      "channel": "left",
      "parameters": [
        { "key": "eq_gain_l_0", "name": "20 Hz", "type": "range", "unit": "dB", "label": "20 Hz",
          "layout": "vertical", "band": 0, "min": -15, "max": 15, "step": 1, "default": 0, "current": 0 },
        "… bands 1–14 …"
      ]
    },
    { "name": "EQ Bands (Right)", "layout": "eq-bands", "channel": "right", "parameters": [ "… eq_gain_r_0 … eq_gain_r_14 …" ] }
  ]
}
```

#### Groups

| Field | Notes |
|---|---|
| `name`, `description` | Display text. |
| `layout` | `eq-bands`, `eq-presets`, or none. The device UI also knows `biquad-manual`, which this firmware does not send. |
| `channel` | `left` / `right`, for `eq-bands` groups. |
| `collapsible`, `collapsed` | Optional. Supported by the device UI, not sent by this firmware. |

#### Parameters

| Field | Notes |
|---|---|
| `key` | Name used for writes. |
| `type` | `range` (slider), `enum` (pick one of `values`) or `float` (number input; device UI only, not sent by this firmware). |
| `min`, `max`, `step`, `default`, `unit` | For `range` / `float`. |
| `values[]` | `{ value, name }` options, for `enum`. |
| `current` | Current value. May be `null` ("not available", e.g. filter values before audio is running); show it as `n/a` and disable the control. |
| `label`, `band`, `layout: "vertical"` | Band slider hints: label (`"80 Hz"`), band index 0–14, and vertical layout. |
| `readonly`, `decimals` | Optional. Supported by the device UI. |

#### Bands

The 15 bands, keyed `eq_gain_l_<n>` and `eq_gain_r_<n>`, each −15 to +15 dB in 1 dB steps:

| n | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Hz | 20 | 32 | 50 | 80 | 125 | 200 | 315 | 500 | 800 | 1250 | 2000 | 3150 | 5000 | 8000 | 16000 |

#### Presets

`eq_profile_l` / `eq_profile_r` take one of these values:

| Value | Preset |
|---|---|
| 0 | Flat |
| 1–10 | LF 60, 70, 80, 90, 100, 110, 120, 130, 140, 150 Hz Cutoff |
| 11–20 | HF 60, 70, 80, 90, 100, 110, 120, 130, 140, 150 Hz Cutoff |

#### Which groups to show

The current `eq_ui_mode` decides which groups are shown. These rules come from `settingsUI.updateGroupVisibility` in the device UI:

| `eq_ui_mode` | Mode | Groups shown (besides those without `layout`) |
|---|---|---|
| 0 | Off | none |
| 1 | 15-Band | `eq-bands` with `channel: "left"` only |
| 2 | 15-Band Bi-Amp | both `eq-bands` groups |
| 3 | Presets | `eq-presets` |
| 4 | Manual biquads (`biquad-manual`) | not offered by this firmware |

Groups without a `layout` (Channel Gain, EQ Mode) are always shown.

### `GET /api/eq/settings`

**Verified.** A flat map of stored EQ values.

```json
{
  "eq_mode": 6, "eq_ui_mode": 1,
  "eq_profile_left": 0, "eq_profile_right": 0,
  "channel_gain_left": 0, "channel_gain_right": 0,
  "eq_gain_l_0": 0, "eq_gain_r_0": 0,
  "…": "…",
  "eq_gain_l_14": 0, "eq_gain_r_14": 0
}
```

**The key names do not all match the schema.**

| Schema key (use for writes) | Settings key |
|---|---|
| `channel_gain_l` / `channel_gain_r` | `channel_gain_left` / `channel_gain_right` |
| `eq_profile_l` / `eq_profile_r` | `eq_profile_left` / `eq_profile_right` |
| `eq_gain_l_<n>`, `eq_ui_mode` | same |
| — | `eq_mode` (internal, not in schema) |

**Use the schema as the source of values.** The device UI picks each value in this order: schema `current`, then `settings[key]`, then `default`. Settings are only a fallback.

### `POST /api/eq/settings`

**From device UI. Also used by the app and tested against a mock.** Changes one EQ value.

```http
POST /api/eq/settings
Content-Type: application/json

{"eq_gain_l_3": 6}
```

- Send **one key per request**, using the **schema** key name.
- Values: `parseInt` for bands and enums, `parseFloat` for other ranges.
- The device UI writes when the slider is released (`change`), not while dragging.
- After a change to `eq_ui_mode`, reload `/api/eq/schema` and `/api/eq/settings`, because the visible groups change.
- In modes 1–3 the device recalculates the filters after band or preset changes. The device UI reloads the schema to show them; this firmware's schema shows no filter values, so a reload isn't needed.
- The response body is not used.

## Generic parameter endpoints

**From device UI.** Generic key/value access, used by the General, DAC and DSP tabs.

| Request | Purpose |
|---|---|
| `GET /get?param=<key>` | Read one value as plain text. Strings for `hostname` and `snapserver_host`; `snapserver_port` may be empty. Otherwise numeric. |
| `POST /post?param=<key>&value=<url-encoded value>` | Write one value. No body. |
| `DELETE /delete?param=<key>` | Remove the stored value (back to default). |

The device UI uses at least the keys `dspFlow`, the DSP flow parameters, `hostname`, `snapserver_host` and `snapserver_port`.

## Other endpoints

| Request | Status | Notes |
|---|---|---|
| `GET /capabilities?tab=general` | from device UI | General settings (format not captured). |
| `POST /restart` | from device UI | Restarts the device. |
| `GET /` | verified | Device web UI. Static files: `index.js`, `settings-ui.js`, `styles.css`, `general-settings.html`, `dac-settings.html`, `dsp-settings.html`, `eq-settings.html`. |
| `GET /api/capabilities`, `/api/dsp`, `/api/flows`, `/api/settings`, `/api/info`, `/api/status` | verified | `404`: do not exist. |

## How the app uses the API

| Code | Responsibility |
|---|---|
| `src/app/services/louder-esp32-device.service.ts` | The device: address, web UI link, **the one request queue** for all requests, timeout, error messages, `saving`. |
| `src/app/services/louder-esp32-dsp-flow.service.ts` | DSP flows: `GET /capabilities?tab=dsp`, `POST /post?param=dspFlow…` and `POST /post?param=<key>…`. |
| `src/app/services/louder-esp32-equalizer.service.ts` | 15-band EQ: `GET /api/eq/schema`, then `GET /api/eq/settings`, then `POST /api/eq/settings`. |
| `src/app/model/louder-esp32-device.model.ts` | `isEsp32Host()`: detects ESP32 Snapcast clients (`os: "esp32"` / `arch: "xtensa"`). |
| `src/app/model/louder-esp32-dsp-flow.model.ts`, `louder-esp32-equalizer.model.ts` | Types, response checks, value lookup and group visibility rules. |
| `src/app/components/esp32-dsp/` | The complete UI (device header, DSP Flow and Equalizer tabs). Shown in the client details (`client-info`) for ESP32 clients, with the address reported by Snapcast. |
| `src/app/pages/esp32-eq/` | Hidden developer route `/esp32-eq/<ip>[?tab=eq]` (not linked in the app, nothing saved). |

Rules:

- **One request at a time, device-wide:** the DSP flow and equalizer services both send every request through `LouderEsp32DeviceService.request()`. Requests run strictly one after another, so a flow switch can't overtake a pending parameter write, and a DSP flow write never overlaps an equalizer write.
- **Requests stay with their device:** each request uses the address it was queued with, so switching devices never redirects a pending write.
- **Timeout:** 5 s per request (10 s for the equalizer load, which reads schema and settings).
- **Writes:**
  - **DSP flows:** slider writes are debounced by 300 ms, and a flow switch is sent right away.
  - **Equalizer:** faders write when released; knobs write debounced by 300 ms.
  - **Both:** the UI updates immediately, and replies don't overwrite what the user is dragging.
- **Response checks:** each response is checked before use (`isDspFlowSettings`, `isEqSchema`). A wrong format shows an error instead of breaking the page.

Tests: `louder-esp32-device.service.spec.ts`, `louder-esp32-dsp-flow.service.spec.ts` and `louder-esp32-equalizer.service.spec.ts` (fixtures taken from a real device).
