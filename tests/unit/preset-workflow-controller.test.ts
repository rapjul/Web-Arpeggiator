import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, UnsupportedSettingsVersionError } from "@core/settings-contract.js";
import { FACTORY_PRESETS } from "@/config/factory-presets.js";
import { createPresetWorkflowController } from "@ui/preset-workflow-controller.js";

const controllers: Array<ReturnType<typeof createPresetWorkflowController>> = [];

/** Overrides for the preset workflow test fixture. */
interface CreateFixtureOptions {
    confirm?: (message: string) => boolean;
    /** Creates a reader for each file import when provided. */
    fileReaderFactory?: () => FileReader;
    getPresetStore?: () => unknown;
    isAnotherModalOpen?: () => boolean;
    navigatorRef?: { clipboard?: { writeText: (value: string) => Promise<void> } };
    onBeforeOpenFuturePresetDialog?: () => void;
    onUrlPresetRecognized?: () => void;
    search?: string;
}

/**
 * Creates a complete DOM and controller fixture for testing preset workflows.
 *
 * @param {CreateFixtureOptions} [options] - Optional overrides for navigator, confirm, and store.
 */
function createFixture(options: CreateFixtureOptions = {}) {
    const sharePresetButton = document.createElement("button");
    const savePresetButton = document.createElement("button");
    const savePresetToBrowserButton = document.createElement("button");
    const loadPresetButton = document.createElement("button");
    const loadPresetInput = document.createElement("input");
    const loadSavedPresetButton = document.createElement("button");
    const clearSavedPresetButton = document.createElement("button");
    const deleteSavedPresetButton = document.createElement("button");
    const presetNameInput = document.createElement("input");
    const savedPresetSelect = document.createElement("select");
    const factoryOption = document.createElement("option");
    factoryOption.value = FACTORY_PRESETS[0].id;
    const savedOption = document.createElement("option");
    savedOption.value = "saved-1";
    savedPresetSelect.append(factoryOption, savedOption);
    const appMain = document.createElement("main");
    appMain.id = "app-main";
    const futureOverlay = document.createElement("div");
    futureOverlay.id = "future-preset-overlay";
    futureOverlay.setAttribute("aria-hidden", "true");
    const futureDialog = document.createElement("div");
    futureDialog.id = "future-preset-dialog";
    const futureCancel = document.createElement("button");
    futureCancel.id = "future-preset-cancel";
    const futureConfirm = document.createElement("button");
    futureConfirm.id = "future-preset-confirm";
    futureDialog.append(futureCancel, futureConfirm);
    futureOverlay.appendChild(futureDialog);
    document.body.append(
        sharePresetButton,
        savePresetButton,
        savePresetToBrowserButton,
        loadPresetButton,
        loadPresetInput,
        loadSavedPresetButton,
        clearSavedPresetButton,
        deleteSavedPresetButton,
        presetNameInput,
        savedPresetSelect,
        appMain,
        futureOverlay,
    );

    let settings = { ...DEFAULT_SETTINGS };
    const defaultStore = {
        save: vi.fn(async () => ({ id: "saved-1" })),
        get: vi.fn(async () => ({ id: "saved-1", name: "Saved", settings })),
        loadLatest: vi.fn(async () => ({ id: "saved-1", name: "Saved", settings })),
        clear: vi.fn(async () => {}),
        remove: vi.fn(async () => {}),
    };
    const clipboard = { writeText: vi.fn(async () => {}) };
    const applySettingsWithHistory = vi.fn((nextSettings: unknown) => {
        if (!nextSettings || typeof nextSettings !== "object") return { ok: false };
        settings = { ...settings, ...nextSettings };
        return { ok: true };
    });
    const refreshSavedPresetList = vi.fn(async () => {});
    const setActiveSoundStarterCard = vi.fn();
    const showStorageRecovery = vi.fn();
    const hideStorageRecovery = vi.fn();
    const showToast = vi.fn();
    const logger = { warn: vi.fn(), error: vi.fn() };
    const reader = new FileReader();
    let fileContents = "";
    vi.spyOn(reader, "readAsText").mockImplementation(() => {
        Object.defineProperty(reader, "result", {
            configurable: true,
            value: fileContents,
        });
        reader.dispatchEvent(new Event("load"));
    });
    const windowRef = {
        location: {
            origin: "https://example.test",
            pathname: "/",
            search: options.search ?? "",
        },
    };
    const store = options.getPresetStore ? options.getPresetStore() : defaultStore;
    const controller = createPresetWorkflowController({
        dom: {
            sharePresetButton,
            savePresetButton,
            savePresetToBrowserButton,
            loadPresetButton,
            loadPresetInput,
            loadSavedPresetButton,
            clearSavedPresetButton,
            deleteSavedPresetButton,
            presetNameInput,
            savedPresetSelect,
        },
        windowRef,
        navigatorRef: options.navigatorRef ?? { clipboard },
        fileReaderFactory: options.fileReaderFactory ?? (() => reader),
        confirm: options.confirm ?? (() => true),
        factoryPresets: FACTORY_PRESETS,
        getPresetStore: () => store as ReturnType<typeof defaultStore.get>,
        getAllSettings: () => settings,
        applySettingsWithHistory,
        generateFilename: () => "arpeggio",
        refreshSavedPresetList,
        setActiveSoundStarterCard,
        showStorageRecovery,
        hideStorageRecovery,
        showToast,
        onUrlPresetRecognized: options.onUrlPresetRecognized,
        isAnotherModalOpen: options.isAnotherModalOpen,
        onBeforeOpenFuturePresetDialog: options.onBeforeOpenFuturePresetDialog,
        logger,
    });
    controller.initialize();
    controllers.push(controller);

    return {
        appMain,
        applySettingsWithHistory,
        clearSavedPresetButton,
        clipboard,
        controller,
        deleteSavedPresetButton,
        fileContents: (contents: string) => {
            fileContents = contents;
        },
        futureConfirm,
        futureOverlay,
        hideStorageRecovery,
        loadPresetButton,
        loadPresetInput,
        loadSavedPresetButton,
        logger,
        presetNameInput,
        reader,
        refreshSavedPresetList,
        savePresetButton,
        savePresetToBrowserButton,
        savedPresetSelect,
        setActiveSoundStarterCard,
        settings: () => settings,
        sharePresetButton,
        showStorageRecovery,
        showToast,
        store: defaultStore,
        windowRef,
    };
}

/**
 * Dispatches a synthetic file import event with the given contents.
 *
 * @param {ReturnType<typeof createFixture>} fixture - Test fixture.
 * @param {string} contents - Text contents of the mock file.
 */
function dispatchFileImport(fixture: ReturnType<typeof createFixture>, contents: string) {
    fixture.fileContents(contents);
    const file = new File([contents], "preset.json", { type: "application/json" });
    Object.defineProperty(fixture.loadPresetInput, "files", {
        configurable: true,
        value: [file],
    });
    fixture.loadPresetInput.dispatchEvent(new Event("change", { bubbles: true }));
}

/** Flushes microtask queue. */
async function flushPromises() {
    for (let i = 0; i < 10; i++) {
        await Promise.resolve();
    }
}

describe("preset workflow controller", () => {
    afterEach(() => {
        controllers.splice(0).forEach((controller) => {
            controller.destroy();
        });
        document.body.replaceChildren();
    });

    it("reports clipboard failures and malformed imported files", async () => {
        const fixture = createFixture();
        fixture.clipboard.writeText.mockRejectedValueOnce(new Error("clipboard denied"));
        fixture.clipboard.writeText.mockClear();
        fixture.sharePresetButton.click();
        await Promise.resolve();
        await Promise.resolve();
        expect(fixture.showToast).toHaveBeenCalledWith(
            expect.stringContaining("Failed to copy link"),
            "error",
        );

        dispatchFileImport(fixture, "not-json");
        expect(fixture.showToast).toHaveBeenCalledWith("Failed to load preset.", "error");
        expect(fixture.logger.error).toHaveBeenCalledWith(
            "Failed to copy share link:",
            expect.any(Error),
        );
        expect(fixture.logger.error).toHaveBeenCalledWith(
            "Failed to load preset:",
            expect.any(Error),
        );
    });

    it("opens compatible loading for future versions and saves factory selections safely", async () => {
        const fixture = createFixture();
        fixture.applySettingsWithHistory.mockReturnValueOnce({
            ok: false,
            error: new UnsupportedSettingsVersionError(2),
        });
        dispatchFileImport(fixture, JSON.stringify({ settingsVersion: 2 }));
        expect(fixture.futureOverlay.getAttribute("aria-hidden")).toBe("false");

        fixture.futureConfirm.click();
        expect(fixture.applySettingsWithHistory).toHaveBeenCalledWith(
            { settingsVersion: 2 },
            { allowFutureVersion: true },
        );
        fixture.savedPresetSelect.value = FACTORY_PRESETS[0].id;
        fixture.loadSavedPresetButton.click();
        await Promise.resolve();
        expect(fixture.setActiveSoundStarterCard).toHaveBeenCalledWith(FACTORY_PRESETS[0].id);
    });

    it("protects factory presets and exposes browser-storage recovery", async () => {
        const fixture = createFixture();
        fixture.savedPresetSelect.value = FACTORY_PRESETS[0].id;
        fixture.deleteSavedPresetButton.click();

        expect(fixture.showToast).toHaveBeenCalledWith(
            "Factory presets cannot be deleted.",
            "info",
        );

        fixture.savedPresetSelect.value = "saved-1";
        fixture.store.remove.mockRejectedValueOnce(new Error("storage unavailable"));
        fixture.deleteSavedPresetButton.click();
        await Promise.resolve();
        expect(fixture.showStorageRecovery).toHaveBeenCalled();
        expect(fixture.logger.error).toHaveBeenCalledWith(
            "Failed to delete saved preset:",
            expect.any(Error),
        );
    });

    it("copies share URL to clipboard on success", async () => {
        const fixture = createFixture();
        fixture.sharePresetButton.click();
        await Promise.resolve();

        expect(fixture.clipboard.writeText).toHaveBeenCalledWith(
            expect.stringContaining("https://example.test/?"),
        );
        expect(fixture.showToast).toHaveBeenCalledWith(
            "Share link copied to clipboard!",
            "success",
        );
    });

    it("reports failure when clipboard API is completely missing from navigator", async () => {
        const fixture = createFixture({ navigatorRef: {} });
        fixture.sharePresetButton.click();
        await Promise.resolve();
        await Promise.resolve();

        expect(fixture.logger.error).toHaveBeenCalledWith(
            "Failed to copy share link:",
            expect.any(Error),
        );
        expect(fixture.showToast).toHaveBeenCalledWith(
            expect.stringContaining("Failed to copy link. Generated URL:"),
            "error",
        );
    });

    it("loads preset from URL search parameters when valid changes exist", () => {
        const fixture = createFixture({ search: "?bpm=140" });
        fixture.controller.loadPresetFromUrl();

        expect(fixture.applySettingsWithHistory).toHaveBeenCalledWith(
            expect.objectContaining({ bpm: 140 }),
        );
        expect(fixture.showToast).toHaveBeenCalledWith("Preset loaded from URL link!", "success");
    });

    it("ignores loadPresetFromUrl when URL parameters match current settings or are empty", () => {
        const fixture = createFixture({ search: "" });
        fixture.controller.loadPresetFromUrl();

        expect(fixture.applySettingsWithHistory).not.toHaveBeenCalled();
    });

    it("notifies onUrlPresetRecognized when URL search parameters contain recognized preset keys matching current settings", () => {
        const onUrlPresetRecognized = vi.fn();
        const fixture = createFixture({
            search: "?bpm=120",
            onUrlPresetRecognized,
        });

        fixture.controller.loadPresetFromUrl();

        expect(onUrlPresetRecognized).toHaveBeenCalledOnce();
        // Since bpm=120 matches default settings, no history change is applied
        expect(fixture.applySettingsWithHistory).not.toHaveBeenCalled();
    });

    it("does not notify onUrlPresetRecognized when search parameters are empty or contain only unrecognized keys", () => {
        const onUrlPresetRecognized = vi.fn();
        const fixture = createFixture({
            search: "?foo=bar&utm_source=test",
            onUrlPresetRecognized,
        });

        fixture.controller.loadPresetFromUrl();

        expect(onUrlPresetRecognized).not.toHaveBeenCalled();
        expect(fixture.applySettingsWithHistory).not.toHaveBeenCalled();
    });

    it("downloads preset and saves to browser storage on save button click", async () => {
        const originalCreateObjectURL = URL.createObjectURL;
        const originalRevokeObjectURL = URL.revokeObjectURL;
        URL.createObjectURL = vi.fn(() => "blob:https://example.test/mock-blob");
        URL.revokeObjectURL = vi.fn();
        try {
            const fixture = createFixture();
            fixture.savePresetButton.click();
            await flushPromises();

            expect(URL.createObjectURL).toHaveBeenCalled();
            expect(fixture.store.save).toHaveBeenCalled();
            expect(fixture.refreshSavedPresetList).toHaveBeenCalledWith("saved-1");
            expect(fixture.hideStorageRecovery).toHaveBeenCalled();
            expect(fixture.showToast).toHaveBeenCalledWith("Preset saved!", "success");
        } finally {
            URL.createObjectURL = originalCreateObjectURL;
            URL.revokeObjectURL = originalRevokeObjectURL;
        }
    });

    it("shows storage recovery if store save fails during file download save", async () => {
        const originalCreateObjectURL = URL.createObjectURL;
        const originalRevokeObjectURL = URL.revokeObjectURL;
        URL.createObjectURL = vi.fn(() => "blob:https://example.test/mock-blob");
        URL.revokeObjectURL = vi.fn();
        try {
            const fixture = createFixture();
            fixture.store.save.mockRejectedValueOnce(new Error("IndexedDB quota exceeded"));
            fixture.savePresetButton.click();
            await flushPromises();

            expect(fixture.showStorageRecovery).toHaveBeenCalled();
            expect(fixture.logger.warn).toHaveBeenCalledWith(
                "Failed to save preset to browser storage:",
                expect.any(Error),
            );
            expect(fixture.showToast).toHaveBeenCalledWith(
                "Preset downloaded, but browser save failed.",
                "info",
            );
        } finally {
            URL.createObjectURL = originalCreateObjectURL;
            URL.revokeObjectURL = originalRevokeObjectURL;
        }
    });

    it("saves preset to browser storage when savePresetToBrowserButton is clicked", async () => {
        const fixture = createFixture();
        fixture.presetNameInput.value = "My Custom Synth";
        fixture.savePresetToBrowserButton.click();
        await flushPromises();

        expect(fixture.store.save).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({ name: "My Custom Synth", source: "save" }),
        );
        expect(fixture.showToast).toHaveBeenCalledWith("Preset saved to browser!", "success");
    });

    it("handles browser save failure when savePresetToBrowserButton is clicked", async () => {
        const fixture = createFixture();
        fixture.store.save.mockRejectedValueOnce(new Error("Save failed"));
        fixture.savePresetToBrowserButton.click();
        await flushPromises();

        expect(fixture.showToast).toHaveBeenCalledWith("Browser save failed.", "error");
    });

    it("loads non-factory saved preset from browser storage", async () => {
        const fixture = createFixture();
        fixture.savedPresetSelect.value = "saved-1";
        fixture.loadSavedPresetButton.click();
        await flushPromises();

        expect(fixture.store.get).toHaveBeenCalledWith("saved-1");
        expect(fixture.applySettingsWithHistory).toHaveBeenCalled();
        expect(fixture.showToast).toHaveBeenCalledWith(
            "Loaded saved preset from browser storage.",
            "success",
        );
    });

    it("shows info toast when no saved preset record is found in browser storage", async () => {
        const fixture = createFixture();
        const option = document.createElement("option");
        option.value = "nonexistent-id";
        fixture.savedPresetSelect.appendChild(option);
        fixture.savedPresetSelect.value = "nonexistent-id";
        fixture.store.get.mockResolvedValueOnce(null);
        fixture.loadSavedPresetButton.click();
        await flushPromises();

        expect(fixture.showToast).toHaveBeenCalledWith("No saved preset found yet.", "info");
    });

    it("shows error toast when saved preset has incompatible version", async () => {
        const fixture = createFixture();
        fixture.savedPresetSelect.value = "saved-1";
        fixture.applySettingsWithHistory.mockReturnValueOnce({ ok: false });
        fixture.loadSavedPresetButton.click();
        await flushPromises();

        expect(fixture.showToast).toHaveBeenCalledWith(
            "Saved preset requires a newer version of Web Arpeggiator.",
            "error",
        );
    });

    it("handles error when store.get throws while loading saved preset", async () => {
        const fixture = createFixture();
        fixture.savedPresetSelect.value = "saved-1";
        fixture.store.get.mockRejectedValueOnce(new Error("Corrupt IDB"));
        fixture.loadSavedPresetButton.click();
        await flushPromises();

        expect(fixture.logger.error).toHaveBeenCalledWith(
            "Failed to load saved preset:",
            expect.any(Error),
        );
        expect(fixture.showStorageRecovery).toHaveBeenCalled();
        expect(fixture.showToast).toHaveBeenCalledWith("Failed to load saved preset.", "error");
    });

    it("clears saved presets when user confirms", async () => {
        const fixture = createFixture({ confirm: () => true });
        fixture.clearSavedPresetButton.click();
        await flushPromises();

        expect(fixture.store.clear).toHaveBeenCalled();
        expect(fixture.refreshSavedPresetList).toHaveBeenCalled();
        expect(fixture.showToast).toHaveBeenCalledWith("Saved browser presets cleared.", "success");
    });

    it("aborts clearing saved presets when user cancels confirmation", async () => {
        const fixture = createFixture({ confirm: () => false });
        fixture.clearSavedPresetButton.click();
        await flushPromises();

        expect(fixture.store.clear).not.toHaveBeenCalled();
    });

    it("handles error when store.clear throws", async () => {
        const fixture = createFixture({ confirm: () => true });
        fixture.store.clear.mockRejectedValueOnce(new Error("IDB clear error"));
        fixture.clearSavedPresetButton.click();
        await flushPromises();

        expect(fixture.logger.error).toHaveBeenCalledWith(
            "Failed to clear saved presets:",
            expect.any(Error),
        );
        expect(fixture.showStorageRecovery).toHaveBeenCalled();
        expect(fixture.showToast).toHaveBeenCalledWith("Failed to clear saved presets.", "error");
    });

    it("shows info toast when deleting with no preset selected", () => {
        const fixture = createFixture();
        fixture.savedPresetSelect.value = "";
        fixture.deleteSavedPresetButton.click();

        expect(fixture.showToast).toHaveBeenCalledWith("No saved preset selected.", "info");
    });

    it("clicks hidden file input when loadPresetButton is clicked", () => {
        const fixture = createFixture();
        const clickSpy = vi.spyOn(fixture.loadPresetInput, "click");
        fixture.loadPresetButton.click();

        expect(clickSpy).toHaveBeenCalled();
    });

    it("imports valid file, applies settings, and automatically saves to browser storage", async () => {
        const fixture = createFixture();
        dispatchFileImport(fixture, JSON.stringify({ bpm: 130 }));
        await Promise.resolve();

        expect(fixture.applySettingsWithHistory).toHaveBeenCalledWith({ bpm: 130 });
        expect(fixture.store.save).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({ name: "preset.json", source: "import" }),
        );
        expect(fixture.showToast).toHaveBeenCalledWith("Preset loaded!", "success");
    });

    it("shows storage recovery when store is unavailable during file import", async () => {
        const fixture = createFixture({ getPresetStore: () => undefined });
        dispatchFileImport(fixture, JSON.stringify({ bpm: 130 }));
        await Promise.resolve();

        expect(fixture.showStorageRecovery).toHaveBeenCalled();
    });

    it("handles file import with null file or non-object result", () => {
        const fixture = createFixture();
        fixture.loadPresetInput.dispatchEvent(new Event("change", { bubbles: true }));

        expect(fixture.applySettingsWithHistory).not.toHaveBeenCalled();
    });

    it("cleans up event listeners and future preset dialog on destroy", () => {
        const fixture = createFixture();
        fixture.controller.destroy();
        fixture.sharePresetButton.click();

        expect(fixture.clipboard.writeText).not.toHaveBeenCalled();
    });

    it("tracks isImportPending during file reader execution and resets on finish", () => {
        const fixture = createFixture();
        let triggerLoad: (() => void) | null = null;
        vi.spyOn(fixture.reader, "readAsText").mockImplementation(() => {
            triggerLoad = () => {
                Object.defineProperty(fixture.reader, "result", {
                    configurable: true,
                    value: JSON.stringify({ bpm: 128 }),
                });
                fixture.reader.dispatchEvent(new Event("load"));
            };
        });

        expect(fixture.controller.isImportPending()).toBe(false);

        // Initiate file import
        const file = new File(["{}"], "preset.json", { type: "application/json" });
        Object.defineProperty(fixture.loadPresetInput, "files", {
            configurable: true,
            value: [file],
        });
        fixture.loadPresetInput.dispatchEvent(new Event("change", { bubbles: true }));

        // While reader has not resolved, isImportPending is true
        expect(fixture.controller.isImportPending()).toBe(true);

        // Resolve reader
        triggerLoad?.();
        expect(fixture.controller.isImportPending()).toBe(false);
    });

    it("tracks isImportPending and resets on reader error", () => {
        const fixture = createFixture();
        let triggerError: (() => void) | null = null;
        vi.spyOn(fixture.reader, "readAsText").mockImplementation(() => {
            triggerError = () => {
                fixture.reader.dispatchEvent(new Event("error"));
            };
        });

        const file = new File(["{}"], "preset.json", { type: "application/json" });
        Object.defineProperty(fixture.loadPresetInput, "files", {
            configurable: true,
            value: [file],
        });
        fixture.loadPresetInput.dispatchEvent(new Event("change", { bubbles: true }));

        expect(fixture.controller.isImportPending()).toBe(true);
        triggerError?.();
        expect(fixture.controller.isImportPending()).toBe(false);
        expect(fixture.showToast).toHaveBeenCalledWith("Failed to load preset.", "error");
    });

    it.each(["load", "error", "abort"])(
        "keeps a second file import pending after the first reader emits %s",
        (firstEvent: string) => {
            const firstReader = new FileReader();
            const secondReader = new FileReader();
            vi.spyOn(firstReader, "readAsText").mockImplementation(() => {});
            vi.spyOn(secondReader, "readAsText").mockImplementation(() => {});
            const fileReaderFactory = vi.fn(() => secondReader).mockReturnValueOnce(firstReader);
            const fixture = createFixture({ fileReaderFactory });

            dispatchFileImport(fixture, "{}");
            dispatchFileImport(fixture, "{}");
            firstReader.dispatchEvent(new Event(firstEvent));
            expect(fixture.controller.isImportPending()).toBe(true);

            Object.defineProperty(secondReader, "result", { value: '{"bpm":141}' });
            secondReader.dispatchEvent(new Event("load"));
            expect(fixture.applySettingsWithHistory).toHaveBeenCalledWith({ bpm: 141 });
            expect(fixture.controller.isImportPending()).toBe(false);
        },
    );

    /** Exercises each file reader callback after the controller has been destroyed. */
    it.each(["load", "error", "abort"])(
        "ignores a pending file reader's %s event after destroy",
        (eventType: string) => {
            const fixture = createFixture();
            vi.spyOn(fixture.reader, "readAsText").mockImplementation(() => {});
            const contents = JSON.stringify({ bpm: 141 });
            dispatchFileImport(fixture, contents);
            expect(fixture.controller.isImportPending()).toBe(true);

            fixture.controller.destroy();
            expect(fixture.controller.isImportPending()).toBe(false);

            Object.defineProperty(fixture.reader, "result", { value: contents });
            fixture.reader.dispatchEvent(new Event(eventType));
            expect(fixture.applySettingsWithHistory).not.toHaveBeenCalled();
            expect(fixture.showToast).not.toHaveBeenCalled();
        },
    );

    it("tracks isFuturePresetDialogOpen and respects isAnotherModalOpen on dismiss", () => {
        let otherModalOpen = true;
        const onBeforeOpenFuturePresetDialog = vi.fn(() => {
            otherModalOpen = false;
        });
        const isAnotherModalOpen = vi.fn(() => otherModalOpen);
        const fixture = createFixture({
            isAnotherModalOpen,
            onBeforeOpenFuturePresetDialog,
        });

        fixture.applySettingsWithHistory.mockReturnValueOnce({
            error: new UnsupportedSettingsVersionError(2),
            ok: false,
        });

        expect(fixture.controller.isFuturePresetDialogOpen()).toBe(false);

        dispatchFileImport(fixture, JSON.stringify({ bpm: 130, settingsVersion: 2 }));

        expect(fixture.controller.isFuturePresetDialogOpen()).toBe(true);
        expect(onBeforeOpenFuturePresetDialog).toHaveBeenCalled();
        expect(fixture.appMain.hasAttribute("inert")).toBe(true);

        // Before dismiss, simulate another modal opening in background
        otherModalOpen = true;
        // Dismiss dialog via overlay click
        fixture.futureOverlay.dispatchEvent(new MouseEvent("click", { bubbles: true }));

        expect(fixture.controller.isFuturePresetDialogOpen()).toBe(false);
        // Because isAnotherModalOpen returned true, inert must NOT be removed from appMain
        expect(fixture.appMain.hasAttribute("inert")).toBe(true);
    });

    it("blocks opening future preset dialog if another modal remains open", () => {
        const isAnotherModalOpen = vi.fn().mockReturnValue(true);
        const onBeforeOpenFuturePresetDialog = vi.fn();
        const fixture = createFixture({
            isAnotherModalOpen,
            onBeforeOpenFuturePresetDialog,
        });

        fixture.applySettingsWithHistory.mockReturnValueOnce({
            error: new UnsupportedSettingsVersionError(2),
            ok: false,
        });

        dispatchFileImport(fixture, JSON.stringify({ bpm: 130, settingsVersion: 2 }));

        expect(onBeforeOpenFuturePresetDialog).toHaveBeenCalled();
        expect(fixture.controller.isFuturePresetDialogOpen()).toBe(false);
        expect(fixture.futureOverlay.getAttribute("aria-hidden")).toBe("true");
    });

    it("tracks isBrowserPresetLoadPending while awaiting browser storage and resets on settle", async () => {
        let resolveStore: ((value: unknown) => void) | null = null;
        const pendingStore = {
            save: vi.fn(async () => ({ id: "saved-1" })),
            get: vi.fn(
                () =>
                    new Promise((resolve) => {
                        resolveStore = resolve;
                    }),
            ),
            loadLatest: vi.fn(async () => null),
            clear: vi.fn(async () => {}),
            remove: vi.fn(async () => {}),
        };
        const fixture = createFixture({ getPresetStore: () => pendingStore });
        fixture.savedPresetSelect.value = "saved-1";

        expect(fixture.controller.isBrowserPresetLoadPending()).toBe(false);
        fixture.loadSavedPresetButton.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        expect(fixture.controller.isBrowserPresetLoadPending()).toBe(true);

        resolveStore?.({ id: "saved-1", name: "Async Preset", settings: { bpm: 140 } });
        await vi.waitFor(() => expect(fixture.controller.isBrowserPresetLoadPending()).toBe(false));
    });

    it.each([false, true])(
        "keeps overlapping browser loads pending when the first settles (error: %s)",
        async (firstFails: boolean) => {
            const first = Promise.withResolvers<unknown>();
            const second = Promise.withResolvers<unknown>();
            const get = vi.fn(() => second.promise).mockReturnValueOnce(first.promise);
            const fixture = createFixture({ getPresetStore: () => ({ get }) });
            fixture.savedPresetSelect.value = "saved-1";

            fixture.loadSavedPresetButton.click();
            fixture.loadSavedPresetButton.click();
            if (firstFails) first.reject(new Error("Read failed."));
            else first.resolve(null);
            await vi.waitFor(() => expect(fixture.showToast).toHaveBeenCalled());
            expect(fixture.controller.isBrowserPresetLoadPending()).toBe(true);

            second.resolve({ id: "saved-1", settings: { bpm: 141 } });
            await vi.waitFor(() =>
                expect(fixture.controller.isBrowserPresetLoadPending()).toBe(false),
            );
            expect(fixture.applySettingsWithHistory).toHaveBeenCalledWith({ bpm: 141 });
        },
    );

    /** Exercises both browser storage outcomes after the controller has been destroyed. */
    it.each(["resolve", "reject"] as const)(
        "ignores a pending browser preset load after destroy when storage emits %s",
        async (outcome: "resolve" | "reject") => {
            const load = Promise.withResolvers<{ id: string; settings: { bpm: number } }>();
            const get = vi.fn(() => load.promise);
            const fixture = createFixture({ getPresetStore: () => ({ get }) });
            fixture.savedPresetSelect.value = "saved-1";
            fixture.loadSavedPresetButton.click();
            expect(fixture.controller.isBrowserPresetLoadPending()).toBe(true);

            fixture.controller.destroy();
            expect(fixture.controller.isBrowserPresetLoadPending()).toBe(false);

            if (outcome === "resolve") load.resolve({ id: "saved-1", settings: { bpm: 141 } });
            else load.reject(new Error("Read failed."));
            await flushPromises();

            expect(fixture.applySettingsWithHistory).not.toHaveBeenCalled();
            expect(fixture.showToast).not.toHaveBeenCalled();
            expect(fixture.showStorageRecovery).not.toHaveBeenCalled();
        },
    );

    it("discards late browser preset load results if another modal opened while storage was reading", async () => {
        let resolveStore: ((value: unknown) => void) | null = null;
        const pendingStore = {
            save: vi.fn(async () => ({ id: "saved-1" })),
            get: vi.fn(
                () =>
                    new Promise((resolve) => {
                        resolveStore = resolve;
                    }),
            ),
            loadLatest: vi.fn(async () => null),
            clear: vi.fn(async () => {}),
            remove: vi.fn(async () => {}),
        };

        let modalOpen = false;
        const fixture = createFixture({
            getPresetStore: () => pendingStore,
            isAnotherModalOpen: () => modalOpen,
        });
        fixture.savedPresetSelect.value = "saved-1";

        fixture.loadSavedPresetButton.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        expect(fixture.controller.isBrowserPresetLoadPending()).toBe(true);

        // While storage is reading in flight, another modal opens
        modalOpen = true;

        // Storage read completes
        resolveStore?.({ id: "saved-1", name: "Async Preset", settings: { bpm: 140 } });
        await vi.waitFor(() => expect(fixture.controller.isBrowserPresetLoadPending()).toBe(false));

        // Settings must NOT have been applied
        expect(fixture.applySettingsWithHistory).not.toHaveBeenCalled();
        expect(fixture.showToast).not.toHaveBeenCalledWith(
            "Loaded saved preset from browser storage.",
            "success",
        );
    });

    it("discards late file import results if another modal opened while reader was reading", async () => {
        let modalOpen = false;
        const fixture = createFixture({
            isAnotherModalOpen: () => modalOpen,
        });

        let triggerLoad: (() => void) | null = null;
        vi.spyOn(fixture.reader, "readAsText").mockImplementation(() => {
            triggerLoad = () => {
                Object.defineProperty(fixture.reader, "result", {
                    configurable: true,
                    value: JSON.stringify({ bpm: 155 }),
                });
                fixture.reader.dispatchEvent(new Event("load"));
            };
        });

        const file = new File(["{}"], "preset.json", { type: "application/json" });
        Object.defineProperty(fixture.loadPresetInput, "files", {
            configurable: true,
            value: [file],
        });
        fixture.loadPresetInput.dispatchEvent(new Event("change", { bubbles: true }));

        expect(fixture.controller.isImportPending()).toBe(true);

        // While reader was reading, another modal opened
        modalOpen = true;

        // FileReader completes
        triggerLoad?.();
        expect(fixture.controller.isImportPending()).toBe(false);

        // Settings must NOT have been applied
        expect(fixture.applySettingsWithHistory).not.toHaveBeenCalled();
        expect(fixture.showToast).not.toHaveBeenCalledWith("Preset loaded!", "success");
    });
});
