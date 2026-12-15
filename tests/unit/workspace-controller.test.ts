import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "@core/settings-contract.js";
import { createWorkspaceController } from "@ui/workspace-controller.js";

const controllers: Array<ReturnType<typeof createWorkspaceController>> = [];

function createFixture(overrides: Partial<Parameters<typeof createWorkspaceController>[0]> = {}) {
    const bpmInput = document.createElement("input");
    bpmInput.id = "bpm";
    const presetNameInput = document.createElement("input");
    const savedPresetSelect = document.createElement("select");
    const loadPresetInput = document.createElement("input");
    const resetTarget = document.createElement("label");
    const resetDefinition = {
        name: "BPM",
        keys: ["bpm"],
        controls: [bpmInput],
        targets: [resetTarget],
    };
    document.body.append(
        bpmInput,
        presetNameInput,
        savedPresetSelect,
        loadPresetInput,
        resetTarget,
    );

    let settings = { ...DEFAULT_SETTINGS, direction: "up" };
    const store = {
        saveLastSession: vi.fn().mockResolvedValue(undefined),
        loadLastSession: vi.fn().mockResolvedValue(null),
    };
    const loadAllSettings = vi.fn((nextSettings: unknown) => {
        if (!nextSettings || typeof nextSettings !== "object") return { ok: false };
        settings = { ...settings, ...nextSettings };
        bpmInput.value = String(settings.bpm);
        return { ok: true };
    });
    const onHistoryChange = vi.fn();
    const onStaticLoopChange = vi.fn();
    const clearActiveSoundStarterCard = vi.fn();
    const showToast = vi.fn();
    const controller = createWorkspaceController({
        documentRef: document,
        dom: { presetNameInput, savedPresetSelect, loadPresetInput },
        getResetDefinitions: () => [resetDefinition],
        getPresetStore: () => store,
        getAllSettings: () => settings,
        loadAllSettings,
        getSelectedPatternDirection: () => settings.direction,
        setSelectedPatternDirection: (direction) => {
            settings = { ...settings, direction };
        },
        clearActiveSoundStarterCard,
        onStaticLoopChange,
        onHistoryChange,
        showToast,
        ...overrides,
    });
    controller.initialize(settings);
    controllers.push(controller);

    return {
        bpmInput,
        clearActiveSoundStarterCard,
        controller,
        loadAllSettings,
        loadPresetInput,
        onHistoryChange,
        onStaticLoopChange,
        presetNameInput,
        resetTarget,
        savedPresetSelect,
        settings: () => settings,
        showToast,
        store,
    };
}

describe("workspace controller", () => {
    afterEach(() => {
        controllers.splice(0).forEach((controller) => {
            controller.destroy();
        });
        document.body.replaceChildren();
    });

    it("coalesces editable input and records a completed history transition", () => {
        const { bpmInput, controller, onHistoryChange, onStaticLoopChange, settings } =
            createFixture();

        settings().bpm = 121;
        bpmInput.dispatchEvent(new Event("input", { bubbles: true }));
        settings().bpm = 122;
        bpmInput.dispatchEvent(new Event("input", { bubbles: true }));
        bpmInput.dispatchEvent(new Event("change", { bubbles: true }));

        expect(controller.getStatus()).toMatchObject({ canUndo: true, canRedo: false });
        expect(onHistoryChange).toHaveBeenCalled();
        expect(onStaticLoopChange).toHaveBeenCalledTimes(3);
    });

    it("ignores metadata and file-picker changes while preserving reset gestures", () => {
        const {
            controller,
            loadPresetInput,
            presetNameInput,
            resetTarget,
            savedPresetSelect,
            settings,
            showToast,
        } = createFixture();
        const initialStatus = controller.getStatus();

        presetNameInput.dispatchEvent(new Event("input", { bubbles: true }));
        savedPresetSelect.dispatchEvent(new Event("input", { bubbles: true }));
        loadPresetInput.dispatchEvent(new Event("input", { bubbles: true }));
        loadPresetInput.dispatchEvent(new Event("change", { bubbles: true }));
        expect(controller.getStatus()).toEqual(initialStatus);

        settings().bpm = 155;
        resetTarget.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
        expect(settings().bpm).toBe(120);
        expect(showToast).toHaveBeenCalledWith("Reset BPM to default.", "info");
        expect(controller.getFocusedResetDefinition(document.createElement("input"))).toBeNull();
    });

    it("restores persisted history and normalizes an invalid history payload", async () => {
        const {
            controller,
            loadAllSettings,
            onHistoryChange,
            onStaticLoopChange,
            settings,
            store,
        } = createFixture();
        settings().bpm = 135;
        const history = {
            past: [{ ...settings(), bpm: 120 }],
            present: { ...settings(), bpm: 135 },
            future: [],
        };
        const restored = { ...settings(), bpm: 135 };
        store.loadLastSession.mockResolvedValueOnce({
            settings: restored,
            history,
        });

        await expect(controller.restoreLastSession()).resolves.toBe(true);
        expect(loadAllSettings).toHaveBeenCalledWith(restored);
        expect(onStaticLoopChange).toHaveBeenCalledExactlyOnceWith();
        expect(onHistoryChange).toHaveBeenCalled();
        expect(controller.getStatus()).toMatchObject({ canUndo: true });
    });

    it("skips restoring session when canRestoreSession guard returns false", async () => {
        const allowRestore = false;
        const { controller, loadAllSettings, onStaticLoopChange, store, settings } = createFixture({
            canRestoreSession: () => allowRestore,
        });
        store.loadLastSession.mockResolvedValueOnce({
            settings: { ...settings(), bpm: 150 },
        });

        await expect(controller.restoreLastSession()).resolves.toBe(true);
        expect(loadAllSettings).not.toHaveBeenCalled();
        expect(onStaticLoopChange).not.toHaveBeenCalled();
    });

    it("supersedes pending session restoration and notifies onSettingsInteraction when user modifies settings", async () => {
        const onSettingsInteraction = vi.fn();
        let resolveRestore: ((value: unknown) => void) | null = null;
        const store = {
            saveLastSession: vi.fn().mockResolvedValue(undefined),
            loadLastSession: vi.fn().mockReturnValue(
                new Promise((resolve) => {
                    resolveRestore = resolve;
                }),
            ),
        };

        const { bpmInput, controller, loadAllSettings, settings } = createFixture({
            getPresetStore: () => store,
            onSettingsInteraction,
        });

        expect(controller.hasUserModifiedSettings()).toBe(false);
        expect(onSettingsInteraction).not.toHaveBeenCalled();

        // Start pending session restore in background
        const restorePromise = controller.restoreLastSession();

        // User interacts with a control before delayed restore completes
        bpmInput.value = "145";
        loadAllSettings({ bpm: 145 });
        bpmInput.dispatchEvent(new Event("input", { bubbles: true }));

        expect(controller.hasUserModifiedSettings()).toBe(true);
        expect(onSettingsInteraction).toHaveBeenCalledTimes(1);

        // Subsequent user interaction does not re-trigger callback once marked
        bpmInput.value = "150";
        loadAllSettings({ bpm: 150 });
        bpmInput.dispatchEvent(new Event("change", { bubbles: true }));
        expect(onSettingsInteraction).toHaveBeenCalledTimes(1);

        // Delayed storage read now resolves with stale saved settings
        loadAllSettings.mockClear();
        resolveRestore?.({
            settings: { ...settings(), bpm: 90 },
            history: null,
        });
        await expect(restorePromise).resolves.toBe(true);

        // Stale saved settings must NOT be loaded over user's edits
        expect(loadAllSettings).not.toHaveBeenCalled();
    });

    it("does not mark settings interaction on no-op undo or redo when history is empty", () => {
        const onSettingsInteraction = vi.fn();
        const { controller } = createFixture({ onSettingsInteraction });

        expect(controller.hasUserModifiedSettings()).toBe(false);

        controller.undoSettings();
        expect(controller.hasUserModifiedSettings()).toBe(false);
        expect(onSettingsInteraction).not.toHaveBeenCalled();

        controller.redoSettings();
        expect(controller.hasUserModifiedSettings()).toBe(false);
        expect(onSettingsInteraction).not.toHaveBeenCalled();
    });

    it("does not mark settings interaction on no-op recordCurrentSettings when settings did not change", () => {
        const onSettingsInteraction = vi.fn();
        const { controller } = createFixture({ onSettingsInteraction });

        expect(controller.hasUserModifiedSettings()).toBe(false);

        // Recording current settings without modifying values returns false and does not mark interaction
        const changed = controller.recordCurrentSettings();
        expect(changed).toBe(false);
        expect(controller.hasUserModifiedSettings()).toBe(false);
        expect(onSettingsInteraction).not.toHaveBeenCalled();
    });

    it("does not mark settings interaction when applySettingsWithHistory fails", () => {
        const onSettingsInteraction = vi.fn();
        const { controller } = createFixture({ onSettingsInteraction });

        expect(controller.hasUserModifiedSettings()).toBe(false);

        const result = controller.applySettingsWithHistory(null);
        expect(result.ok).toBe(false);
        expect(controller.hasUserModifiedSettings()).toBe(false);
        expect(onSettingsInteraction).not.toHaveBeenCalled();
    });

    it("does not mark user settings interaction when applySettingsWithHistory applies identical settings", () => {
        const onSettingsInteraction = vi.fn();
        const { controller, settings } = createFixture({ onSettingsInteraction });

        expect(controller.hasUserModifiedSettings()).toBe(false);

        const result = controller.applySettingsWithHistory(settings());
        expect(result.ok).toBe(true);
        expect(controller.hasUserModifiedSettings()).toBe(false);
        expect(onSettingsInteraction).not.toHaveBeenCalled();
    });

    it("marks user settings interaction explicitly via markUserSettingsInteraction", () => {
        const onSettingsInteraction = vi.fn();
        const { controller } = createFixture({ onSettingsInteraction });

        expect(controller.hasUserModifiedSettings()).toBe(false);
        controller.markUserSettingsInteraction();
        expect(controller.hasUserModifiedSettings()).toBe(true);
        expect(onSettingsInteraction).toHaveBeenCalledOnce();

        // Repeated invocation is idempotent
        controller.markUserSettingsInteraction();
        expect(onSettingsInteraction).toHaveBeenCalledOnce();
    });

    it("supports undo, redo, and checking isAtDefault status", () => {
        const { controller, settings } = createFixture();

        expect(controller.getStatus().isAtDefault).toBe(true);

        controller.applySettingsWithHistory({ ...settings(), bpm: 150 });
        expect(settings().bpm).toBe(150);
        expect(controller.getStatus().isAtDefault).toBe(false);
        expect(controller.getStatus().canUndo).toBe(true);

        controller.undoSettings();
        expect(settings().bpm).toBe(120);
        expect(controller.getStatus().canRedo).toBe(true);

        controller.redoSettings();
        expect(settings().bpm).toBe(150);

        // Calling redo when no future states exist should not throw
        controller.redoSettings();
        expect(settings().bpm).toBe(150);
    });

    it("resets all settings back to default and shows toast notification", () => {
        const { controller, settings, showToast } = createFixture();

        controller.applySettingsWithHistory({ ...settings(), bpm: 180 });
        expect(settings().bpm).toBe(180);

        controller.resetAllSettings();
        expect(settings().bpm).toBe(120);
        expect(showToast).toHaveBeenCalledWith(
            "Restored default settings. Undo is available.",
            "info",
        );
    });

    it("records discrete clicks on waveform, pattern, and octave button groups", () => {
        const { clearActiveSoundStarterCard, onStaticLoopChange } = createFixture();

        const patternBtn = document.createElement("button");
        patternBtn.className = "pattern-btn";
        const octaveShiftContainer = document.createElement("div");
        octaveShiftContainer.id = "octave-shift-buttons";
        const octaveShiftBtn = document.createElement("button");
        octaveShiftContainer.appendChild(octaveShiftBtn);

        const unrelatedBtn = document.createElement("button");
        unrelatedBtn.className = "unrelated-btn";

        document.body.append(patternBtn, octaveShiftContainer, unrelatedBtn);

        // Clicking unrelated button does not trigger state change
        unrelatedBtn.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        expect(clearActiveSoundStarterCard).not.toHaveBeenCalled();

        // Clicking pattern button triggers update
        patternBtn.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        expect(clearActiveSoundStarterCard).toHaveBeenCalledTimes(1);
        expect(onStaticLoopChange).toHaveBeenCalledTimes(1);

        // Clicking nested button in octave-shift container triggers update
        octaveShiftBtn.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        expect(clearActiveSoundStarterCard).toHaveBeenCalledTimes(2);
        expect(onStaticLoopChange).toHaveBeenCalledTimes(2);
    });

    it("resolves the focused reset definition for controls and child elements", () => {
        const { bpmInput, controller } = createFixture();

        expect(controller.getFocusedResetDefinition(bpmInput)).toMatchObject({ name: "BPM" });
        expect(controller.getFocusedResetDefinition(null)).toBeNull();
        expect(controller.getFocusedResetDefinition(document.createElement("div"))).toBeNull();
    });

    it("excludes loop count and export duration controls from triggering static loop refresh", () => {
        const { onStaticLoopChange } = createFixture();
        onStaticLoopChange.mockClear();

        const loopCountInput = document.createElement("input");
        loopCountInput.id = "loop-count";
        const tailSecondsInput = document.createElement("input");
        tailSecondsInput.id = "offline-export-tail-seconds";
        const exportModeInput = document.createElement("input");
        exportModeInput.name = "offline-export-mode";

        document.body.append(loopCountInput, tailSecondsInput, exportModeInput);

        loopCountInput.dispatchEvent(new Event("input", { bubbles: true }));
        tailSecondsInput.dispatchEvent(new Event("input", { bubbles: true }));
        exportModeInput.dispatchEvent(new Event("input", { bubbles: true }));

        expect(onStaticLoopChange).not.toHaveBeenCalled();
    });

    it("ignores double-click reset gestures on disabled setting targets", () => {
        const { controller, resetTarget, settings, showToast } = createFixture();

        controller.applySettingsWithHistory({ ...settings(), bpm: 150 });
        expect(settings().bpm).toBe(150);

        // When the target is disabled, double-click does not reset settings
        resetTarget.classList.add("setting-target-disabled");
        resetTarget.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
        expect(settings().bpm).toBe(150);
        expect(showToast).not.toHaveBeenCalled();

        // When enabled, double-click resets setting group to default
        resetTarget.classList.remove("setting-target-disabled");
        resetTarget.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
        expect(settings().bpm).toBe(120);
        expect(showToast).toHaveBeenCalledWith("Reset BPM to default.", "info");
    });

    it("does not schedule autosave on no-op interactions or identical resets", async () => {
        vi.useFakeTimers();
        try {
            const { bpmInput, controller, resetTarget, store } = createFixture();

            // 1. Dispatching input without changing value
            bpmInput.dispatchEvent(new Event("input", { bubbles: true }));
            bpmInput.dispatchEvent(new Event("change", { bubbles: true }));

            // 2. Double-clicking reset target when already at default
            resetTarget.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));

            // 3. Applying identical settings
            controller.applySettingsWithHistory({ ...DEFAULT_SETTINGS, direction: "up" });

            // Fast forward timers past debounce interval
            vi.advanceTimersByTime(3000);
            await Promise.resolve();

            // No save was scheduled because no actual changes occurred
            expect(store.saveLastSession).not.toHaveBeenCalled();
            expect(controller.hasUserModifiedSettings()).toBe(false);
        } finally {
            vi.useRealTimers();
        }
    });
});
