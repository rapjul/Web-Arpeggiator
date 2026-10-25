# Web Arpeggiator Architecture

This document is the authoritative map of the application’s module boundaries. The project separates pure music logic, Tone.js audio behavior, browser persistence, DOM controllers, application state, and PWA lifecycle code while keeping cross-feature composition in `src/app.js`.

## Composition Root

`src/app.js` is the composition root. It creates the injected DOM reference registry and application-state factory, composes the settings manager, and wires callbacks between controllers and the live audio graph. It should not accumulate feature-specific event handlers, DOM lookup details, or platform-specific workflows.

The root retains the integration callbacks needed to connect focused modules to shared state and live audio. Controllers receive platform dependencies through their factory arguments, own their listeners and UI formatting, and expose teardown methods.

## Module Ownership

### Core

`src/core/` contains browser- and audio-independent algorithms and contracts:

- Pattern transformation, scale quantization, randomization, and chord construction.
- Settings validation, merging, history snapshots, and URL preset serialization.
- The shared 480-PPQ musical timeline compiler used by playback, previews, offline audio, and MIDI.
- Audio encoding helpers, MIDI generation, duration calculations, input filtering, and visualizer math.

### Audio

`src/audio/` contains Tone.js synthesis and scheduling plus audio lifecycle orchestration:

- `audio-engine.js` owns the live signal chain and synthesis parameters.
- `pattern-generator.js` owns transport-synchronized scheduling from compiled timeline events.
- `recorder.js` owns real-time recording and offline audio encoding/rendering from the same timeline.
- `runtime-controller.js` owns deferred Tone loading, runtime construction, pending settings, and partial-runtime cleanup.
- `playback-controller.js` owns transport start/stop and suspended AudioContext recovery.
- `static-loop-renderer.js` owns offline rendering for visualizer previews and repeats a pattern through a complete swing phase when required to close the Loop Map boundary.

Real-time recording has one awaited lifecycle: playback waits for capture readiness through `RecorderManager.awaitCaptureReady()` without awaiting the full start transition, cleanup preserves the primary failure, and runtime teardown awaits recorder resource release before disposing the engine. Concurrent stops share one result, and destruction prevents recorder creation after pending audio activation. The recorder taps the final monitored signal at the limiter after post gain, falling back to post gain if limiter creation fails. `Tone.Recorder` is attempted first, with native `MediaRecorder` available as a secure-context fallback when Tone recorder construction fails. Raw takes are retained until replacement or teardown, while decoded PCM is retained only after failed conversions and released after successful export, replacement, or teardown. [ADR 0018](./adr/0018-awaited-recording-lifecycle-and-bounded-audio-resource-ownership.md) records this ownership contract.

### Shared Musical Timeline

`src/core/timeline.js` is the timing boundary shared by every musical output. It materializes the selected pattern once, assigns each event an absolute integer tick position at 480 PPQ, applies the configured swing offset, bounds each gate before the next event, and preserves the authored-note/source-step mapping. [ADR 0015](./adr/0015-shared-480-ppq-musical-timeline-contract.md) records this cross-output timing contract.

Live playback adapts that timeline to `Tone.Pattern` so the existing transport lifecycle remains intact. Static previews and offline audio schedule the compiled events directly. MIDI converts the same absolute starts and ends into delta-time events. These consumers keep Tone transport swing disabled when the timeline has already applied swing, preventing double timing offsets. [ADR 0016](./adr/0016-reproducible-stochastic-pattern-semantics.md) defines the seeded stochastic-pattern behavior that the timeline materializes.

### Storage

`src/storage/` owns persistence contracts and storage adapters:

- `settings-manager.js` serializes and restores the complete settings contract.
- `session-manager.js` coordinates workspace autosave and restoration.
- `presets-store.js` provides IndexedDB browser-preset CRUD and recovery behavior.

### Application State

`src/state/application-state.js` creates isolated shared state for the composition root and injected controllers. It owns transport, pattern, keyboard, waveform fallback, and AudioContext state while preserving the audio-engine proxy for active synth and waveform access.

### UI

`src/ui/` contains DOM controllers and visual rendering:

- Pattern, synth, transport, effects, keyboard, visualizer, note-step, and accessibility controllers own their respective controls.
- `onboarding-controller.js` manages first-visit presentation, interface mode selection, Sound Starter preset loading, on-demand reopening via the header Guide button (`#quick-start-help-btn`), and static 4-step creation workflow guidance with non-destructive dismissal. [ADR 0024](./adr/0024-on-demand-quick-start-and-workflow-guidance.md) records this on-demand guidance and focus restoration contract.
- `interface-mode-controller.js` manages the header-integrated segmented pill control (`[ Simple | Full ]`) with accessible WAI-ARIA `role="radiogroup"` arrow-key navigation, restores the presentation choice before revealing the application shell, persists it separately from musical settings, and hides complete advanced sections. `interface-mode-safety-controller.js` deactivates the virtual keyboard and visualizer and stops recording when Simple mode hides those tools; it restores Full after a real stop failure and ignores stale completions. [ADR 0022](./adr/0022-persisted-interface-mode.md) records this presentation contract.
- `dom-references.js` builds the complete injected DOM reference registry and resolves reset targets for the composition root.
- `workspace-controller.js` coordinates settings history, resets, autosave, and session restoration.
- `export-controls-controller.js` coordinates recording/export controls, automatic or custom effects-tail duration readouts, offline modes, and loop-preview requests.
- `preset-controller.js` renders factory and saved preset lists and sound-starter cards.
- `preset-workflow-controller.js` coordinates URL sharing, file import, future-version confirmation, and browser-preset persistence actions.

Card layouts and input controls use fluid flex wrapping and intrinsic width capping (flush-left `max-width: 480px; margin-inline: 0 auto;` for range sliders and the VU meter, with `#notes` and `#interval` centered via `max-w-[480px] mx-auto block`) to prevent horizontal blowout while maintaining ergonomics on wide screens. [ADR 0021](./adr/0021-fluid-wrapping-and-card-aware-responsive-layout.md) records this responsive layout and typography contract.

### PWA

`src/pwa/pwa.js` owns service-worker registration and update lifecycle integration. The custom service worker remains configured through Vite PWA and Workbox.

## Runtime Flow

Audio-dependent modules remain deferred until an explicit user action:

```text
User action
    ↓
runtime-controller
    ├── load Tone and audio modules
    ├── construct the engine, visualizer, recorder, and pattern controller
    ├── apply pending settings
    └── publish runtime accessors
    ↓
playback-controller / UI controllers
```

Settings changes flow from DOM controllers through injected callbacks into the settings manager and live audio graph. Workspace history and autosave observe document changes without owning the settings schema.

Musical settings flow into `compileTimeline` before they reach an output boundary:

```text
settings + pattern direction
            ↓
     core/timeline.js
       ↙      ↓       ↘
 live Tone   offline   MIDI SMF
 playback    audio     export
```

### Startup, Onboarding & Session Restoration Flow

The composition root orchestrates initial configuration, onboarding presentations, and IndexedDB session restoration in a defined order:

1. **Synchronous Baseline**: The composition root inspects `window.location.search` via `hasPresetUrlParams()`. The helper strictly validates parameter values via `parsePresetFromUrlParams()`, ensuring query strings containing only malformed or invalid values (e.g. `?bpm=oops&notes=invalid`) evaluate to `false` and do not falsely supersede saved user sessions. If valid recognized preset parameters exist, they are parsed and merged with `DEFAULT_SETTINGS` to establish `initialSettings` synchronously, and `workspaceController.markUserSettingsInteraction()` is flagged immediately. `loadAllSettings(initialSettings)` establishes initial DOM control state before revealing `#app-main`, eliminating visual flashing and guaranteeing that shared URL presets hydrate immediately on page load; `workspaceController.initialize(initialSettings)` captures the baseline history tip and reset definitions (for shared-URL sessions, this establishes the shared preset values as the workspace baseline "default" for per-control reset targets, global reset, and the initial undo floor); `onboardingController.initialize()` renders either the Quick Start modal (first-time visitor) or the start overlay (returning visitor). If a shared URL preset is loaded, persistence is scheduled immediately (`scheduleLastSessionSave()`), ensuring subsequent visits without query parameters restore the shared preset configuration.
2. **Background Restoration Launch**: `initialSessionRestorePromise = restoreLastSession()` initiates reading saved workspace state from IndexedDB asynchronously.
3. **Immediate Audio Activation**: When a user clicks a Sound Starter preset, "Start from scratch", or the Start Overlay, `startAudio()` runs first to capture the transient browser audio gesture token before awaiting storage.
4. **Bounded Storage Race**: The activation callback races `initialSessionRestorePromise` against a strict 1,000ms timeout (`waitForInitialSessionRestore()`), ensuring storage latency or a blocked IndexedDB upgrade cannot hang the interface.
5. **Precedence and Restoration Gating**:
   - Explicit onboarding selections (`onPresetSelected`, `onStartFromScratch`) mark `hasAppliedOnboardingChoice = true`, strictly rejecting any pending or late IndexedDB session restoration via `canRestoreSession()`.
   - Start overlay activation (`onStartOverlay`) allows slow session restores to apply only if the workspace remains untouched. If a user modifies settings, `recordCurrentSettings()` marks `hasUserModifiedSettings = true` strictly upon an actual settings transition (`changed === true`), discarding delayed reads to protect active edits while preventing no-op interactions or identical resets from queueing temporary default overwrites into storage.
   - When a shared URL query contains valid recognized preset parameters (`hasPresetUrlParams(window.location.search)`), the parameters hydrate into `initialSettings` synchronously at startup, marking user settings interaction immediately (`hasUserModifiedSettings = true`) even if the settings match default values (a no-op history transition). This guarantees that the shared URL preset takes absolute precedence over any pending or late IndexedDB session restoration (`canRestoreSession()` returns `false`), preventing saved sessions from overwriting the requested URL preset. If the query string contains only unrecognized or invalid values, `hasPresetUrlParams()` returns `false`, allowing saved IndexedDB sessions to restore cleanly without data loss.
   - The audio activation guard (`isActivatingAudio`) spans start overlay activation, Sound Starter selection, and scratch initialization, blocking Guide modal reopening while asynchronous startup is in flight. Furthermore, `onPresetSelected` skips background playback initiation if the Quick Start modal remains visible or if the user explicitly stopped playback during bounded session restoration (`transportActionToken !== capturedTransportToken`).
   - Modal overlay coordination: Opening the Guide modal is guarded by `canOpenModal()`, preventing modal stacking while a file preset import is pending (`isImportPending`), while a browser preset read is in flight (`isBrowserPresetLoadPending`), during transport audio recovery (`playbackController.isStarting()`), during recorder capture initialization (`getRecorderManager()?.isStarting`), or while another modal dialog (`futurePresetDialogController`, `chordConflictDialogController`, `historyController`) is active. Similarly, opening the Reset Defaults and Chord Conflict confirmation dialogs is suppressed during in-flight file preset imports (`isImportPending`) and browser preset reads (`isBrowserPresetLoadPending`), and late file imports and browser preset reads discard their results if another modal opened while reading. Likewise, transport playback initiation is modal-aware (`canStartPlayback()`), cleanly aborting if any modal opened during `AudioContext` recovery or recorder capture initialization. When closing any modal overlay, `#app-main` remains `inert` if another modal dialog remains open (`isAnotherModalOpen()`).
   - For an untouched returning session without URL preset parameters, the restored state applies cleanly, followed by optional URL query preset reconciliation and playback start.

## Source Layout

```text
src/
├── core/       # Pure algorithms and serializable contracts.
├── audio/      # Tone.js engine, scheduling, recording, and audio lifecycle.
├── storage/    # Settings, session, and browser-preset persistence.
├── ui/         # DOM controllers, reference registry, and visual rendering.
├── state/      # Isolated application state factory.
├── pwa/        # Service-worker registration lifecycle.
└── app.js      # Settings and cross-feature callback composition root.
```

## Composition Boundary

The composition root remains intentionally responsible for controller construction, settings-manager composition, and cross-feature callback wiring. DOM references and mutable application state are supplied by focused factories; future changes should preserve those injected contracts and controller ownership boundaries.
