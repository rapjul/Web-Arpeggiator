import { dismissOnboarding, expect, readPersistedSession, test } from "./fixtures/app";

for (const query of ["bpm=120oops", "swing=Infinity"]) {
    /**
     * Verifies invalid URLs preserve saved settings through activation, autosave, and reload.
     * @param fixtures - Isolated browser fixtures for the saved composition.
     */
    test(`preserves the saved composition across malformed URL ${query} and reload`, async ({
        pwaPage: page,
    }) => {
        await dismissOnboarding(page);
        await page.locator("#bpm").fill("175");
        await page.locator("#notes").fill("D4 F4 A4");
        await page.locator("#notes").dispatchEvent("change");
        await page.locator("#synth-type").selectOption("amSynth");
        const savedComposition = { bpm: 175, baseNotes: ["D4", "F4", "A4"], synthType: "amSynth" };
        await expect.poll(() => readPersistedSession(page)).toMatchObject(savedComposition);

        await page.goto(`/index.html?pwa=true&${query}`, { waitUntil: "domcontentloaded" });
        await expect(page.locator("#bpm")).toHaveValue("175");
        await expect(page.locator("#notes")).toHaveValue("D4 F4 A4");
        await expect(page.locator("#synth-type")).toHaveValue("amSynth");
        await dismissOnboarding(page);

        // Observe an autosave after invalid-URL startup so delayed overwrites cannot escape the test.
        await page.locator("#bpm").fill("176");
        await expect
            .poll(() => readPersistedSession(page))
            .toMatchObject({ ...savedComposition, bpm: 176 });
        await page.goto("/index.html?pwa=true", { waitUntil: "domcontentloaded" });
        await expect(page.locator("#bpm")).toHaveValue("176");
        await expect(page.locator("#notes")).toHaveValue("D4 F4 A4");
        await expect(page.locator("#synth-type")).toHaveValue("amSynth");
        await expect
            .poll(() => readPersistedSession(page))
            .toMatchObject({ ...savedComposition, bpm: 176 });
    });
}

test("copies a share URL containing the public preset parameters", async ({ pwaPage: page }) => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await dismissOnboarding(page);

    await page.locator("#bpm").fill("195");
    await page.locator("#notes").fill("D4 F4 A4");
    await page.locator("#notes").dispatchEvent("change");
    await page.locator("#synth-type").selectOption("fmSynth");
    await page.locator("#waveform-buttons button[data-wave='square']").click();
    await page.locator("#harmonicity").fill("2.5");
    await page.locator("#modulation-index").fill("15");
    await page.locator("#scale-root").selectOption("D");
    await page.locator("#scale-type").selectOption("minor");
    await page.locator("#octave-range-buttons input[value='3']").locator("xpath=..").click();

    await page.locator("#share-preset-button").click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).not.toBe("");

    const copiedUrl = new URL(await page.evaluate(() => navigator.clipboard.readText()));
    expect(copiedUrl.searchParams.get("bpm")).toBe("195");
    expect(copiedUrl.searchParams.get("seed")).toMatch(/^\d+$/);
    expect(copiedUrl.searchParams.get("notes")).toBe("D4 F4 A4");
    expect(copiedUrl.searchParams.get("synth")).toBe("fmSynth");
    expect(copiedUrl.searchParams.get("wave")).toBe("square");
    expect(copiedUrl.searchParams.get("harm")).toBe("2.5");
    expect(copiedUrl.searchParams.get("mod")).toBe("15.0");
    expect(copiedUrl.searchParams.get("quant")).toBe("true");
    expect(copiedUrl.searchParams.get("root")).toBe("D");
    expect(copiedUrl.searchParams.get("scale")).toBe("minor");
    expect(copiedUrl.searchParams.get("range")).toBe("3");
});

test("restores a complete shared preset after audio activation", async ({ pwaPage: page }) => {
    await page.goto(
        "/index.html?pwa=true&bpm=195&notes=D4%20F4%20A4&synth=fmSynth&wave=square&harm=2.5&mod=15.0&quant=true&root=D&scale=minor&range=3",
        { waitUntil: "domcontentloaded" },
    );

    await expect(page.locator("#bpm")).toHaveValue("195");
    await expect(page.locator("#notes")).toHaveValue("D4 F4 A4");
    await expect(page.locator("#synth-type")).toHaveValue("fmSynth");
    await expect(page.locator("#waveform-buttons button[data-wave='square']")).toHaveClass(
        /selected/,
    );
    await expect(page.locator("#harmonicity")).toHaveValue("2.5");
    await expect(page.locator("#modulation-index")).toHaveValue("15");
    await expect(page.locator("#scale-quantize-toggle")).toBeChecked();
    await expect(page.locator("#scale-root")).toHaveValue("D");
    await expect(page.locator("#scale-type")).toHaveValue("minor");
    await expect(page.locator("#octave-range-buttons input[value='3']")).toBeChecked();

    await dismissOnboarding(page);
    await expect(page.locator("#play-stop")).toHaveText("Stop Audio");
});

test("clamps out-of-range shared preset values", async ({ pwaPage: page }) => {
    await page.goto("/index.html?pwa=true&bpm=999&gain=100&harm=99.9&range=10", {
        waitUntil: "domcontentloaded",
    });

    await expect(page.locator("#bpm")).toHaveValue("240");
    await expect(page.locator("#post-gain")).toHaveValue("0");
    await expect(page.locator("#harmonicity")).toHaveValue("10");
    await expect(page.locator("#octave-range-buttons input[value='5']")).toBeChecked();

    await dismissOnboarding(page);
    await expect(page.locator("#play-stop")).toHaveText("Stop Audio");
});

test("takes precedence over previously persisted IndexedDB sessions", async ({ pwaPage: page }) => {
    await dismissOnboarding(page);

    // Persist a custom session with 175 BPM and amSynth
    await page.locator("#bpm").fill("175");
    await page.locator("#synth-type").selectOption("amSynth");
    await expect
        .poll(() => readPersistedSession(page))
        .toMatchObject({
            bpm: 175,
            synthType: "amSynth",
        });

    // Navigate to shared preset URL (145 BPM, fmSynth)
    await page.goto("/index.html?pwa=true&bpm=145&synth=fmSynth", {
        waitUntil: "domcontentloaded",
    });

    // URL preset must hydrate immediately and take precedence over saved session
    await expect(page.locator("#bpm")).toHaveValue("145");
    await expect(page.locator("#synth-type")).toHaveValue("fmSynth");

    // Default-matching URL preset (?bpm=120) also supersedes the 175 BPM stored session
    await page.goto("/index.html?pwa=true&bpm=120", {
        waitUntil: "domcontentloaded",
    });

    await expect(page.locator("#bpm")).toHaveValue("120");
    await expect(page.locator("#synth-type")).toHaveValue("synth");
});
