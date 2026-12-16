import {
    clampFloat,
    clampInt,
    hasPresetChanges,
    hasPresetUrlParams,
    NOTES_REGEX,
    parsePresetFromUrlParams,
    serializePresetToUrlParams,
    tryClampFloat,
    tryClampInt,
} from "@core/url-preset.js";
import { describe, expect, test } from "vitest";

describe("URL Preset Domain Module", () => {
    const defaultSettings = {
        bpm: 120,
        swing: 0,
        randomSeed: 123456789,
        postGain: 0,
        baseNotes: ["C4", "E4", "G4"],
        direction: "up",
        interval: "16n",
        scaleQuantize: false,
        scaleRoot: "C",
        scaleType: "major",
        synthType: "synth",
        waveform: "sine",
        harmonicity: 3.0,
        modulationIndex: 10.0,
        dutyCycle: 0.5,
        gateRatio: 0.8,
        octaveShift: 0,
        octaveRange: 1,
        envAttack: 0.01,
        envDecay: 0.1,
        envSustain: 0.3,
        envRelease: 0.5,
        filterCutoff: 4000,
        filterResonance: 1.0,
        delayMix: 0.2,
        reverbMix: 0.3,
        driveMix: 0,
        chorusMix: 0,
        autoPanMix: 0,
        loopCount: 2,
        offlineExportMode: "tail",
        offlineExportTailMode: "auto",
        offlineExportTailSeconds: 2,
    };

    test("clampInt correctly clamps values between bounds and handles invalid inputs", () => {
        expect(clampInt("150", 40, 240, 120)).toBe(150);
        expect(clampInt("300", 40, 240, 120)).toBe(240);
        expect(clampInt("10", 40, 240, 120)).toBe(40);
        expect(clampInt("invalid", 40, 240, 120)).toBe(120);
        expect(clampInt(null, 40, 240, 120)).toBe(120);
    });

    test("clampFloat correctly clamps floating point values between bounds", () => {
        expect(clampFloat("0.5", 0.0, 1.0, 0.0)).toBe(0.5);
        expect(clampFloat("1.8", 0.0, 1.0, 0.0)).toBe(1.0);
        expect(clampFloat("-5.0", 0.0, 1.0, 0.0)).toBe(0.0);
        expect(clampFloat("abc", 0.0, 1.0, 0.5)).toBe(0.5);
    });

    test("tryClampInt strictly parses integers or returns null", () => {
        expect(tryClampInt("150", 40, 240)).toBe(150);
        expect(tryClampInt("300", 40, 240)).toBe(240);
        expect(tryClampInt("10", 40, 240)).toBe(40);
        expect(tryClampInt("invalid", 40, 240)).toBeNull();
        expect(tryClampInt(null, 40, 240)).toBeNull();
        expect(tryClampInt(undefined, 40, 240)).toBeNull();
    });

    test("tryClampFloat strictly parses floats or returns null", () => {
        expect(tryClampFloat("0.5", 0.0, 1.0)).toBe(0.5);
        expect(tryClampFloat("1.8", 0.0, 1.0)).toBe(1.0);
        expect(tryClampFloat("-5.0", 0.0, 1.0)).toBe(0.0);
        expect(tryClampFloat("abc", 0.0, 1.0)).toBeNull();
        expect(tryClampFloat(null, 0.0, 1.0)).toBeNull();
        expect(tryClampFloat(undefined, 0.0, 1.0)).toBeNull();
    });

    test.each([
        "",
        " ",
        "120oops",
        "1.5",
        "1e2",
        "0x78",
        "NaN",
        "Infinity",
        "+Infinity",
        "-Infinity",
        "9".repeat(400),
    ])(
        "rejects malformed or nonfinite integer input %j",
        /** @param value - Raw integer parameter that must be rejected. */
        (value) => {
            expect(tryClampInt(value, 40, 240)).toBeNull();
            expect(clampInt(value, 40, 240, 120)).toBe(120);
            const params = new URLSearchParams({ bpm: value });
            expect(hasPresetUrlParams(params)).toBe(false);
            expect(parsePresetFromUrlParams(params, defaultSettings)).toBeNull();
        },
    );

    test.each([
        "",
        " ",
        "0.5oops",
        "1.2.3",
        "0x10",
        "NaN",
        "Infinity",
        "+Infinity",
        "-Infinity",
        "1e309",
    ])(
        "rejects malformed or nonfinite decimal input %j",
        /** @param value - Raw decimal parameter that must be rejected. */
        (value) => {
            expect(tryClampFloat(value, 0, 1)).toBeNull();
            expect(clampFloat(value, 0, 1, 0.5)).toBe(0.5);
            const params = new URLSearchParams({ swing: value });
            expect(hasPresetUrlParams(params)).toBe(false);
            expect(parsePresetFromUrlParams(params, defaultSettings)).toBeNull();
        },
    );

    /** Verifies complete finite numbers retain decimal notation, signs, and boundary clamping. */
    test("accepts complete numeric values and clamps finite values outside bounds", () => {
        expect(tryClampInt(" +150 ", 40, 240)).toBe(150);
        expect(tryClampInt("40", 40, 240)).toBe(40);
        expect(tryClampInt("240", 40, 240)).toBe(240);
        expect(tryClampInt("-10", 40, 240)).toBe(40);
        expect(tryClampFloat(" +.5 ", 0, 1)).toBe(0.5);
        expect(tryClampFloat("1.", 0, 1)).toBe(1);
        expect(tryClampFloat("1e-1", 0, 1)).toBe(0.1);
        expect(tryClampFloat("-1e2", 0, 1)).toBe(0);
        expect(tryClampFloat("1e2", 0, 1)).toBe(1);
    });

    /** Verifies malformed parameters are ignored while valid parameters still grant URL precedence. */
    test("applies valid parameters while ignoring malformed numbers in a mixed URL", () => {
        const params = new URLSearchParams("bpm=120oops&swing=Infinity&synth=fmSynth");
        const currentSettings = { ...defaultSettings, bpm: 175, swing: 0.25 };
        expect(hasPresetUrlParams(params)).toBe(true);
        expect(parsePresetFromUrlParams(params, currentSettings)).toEqual({
            ...currentSettings,
            synthType: "fmSynth",
        });
    });

    test("NOTES_REGEX strictly validates note sequences including bare notes", () => {
        expect(NOTES_REGEX.test("C4 E4 G4")).toBe(true);
        expect(NOTES_REGEX.test("F#3 Bb4 Db5")).toBe(true);
        expect(NOTES_REGEX.test("C4")).toBe(true);
        expect(NOTES_REGEX.test("C E G")).toBe(true);
        expect(NOTES_REGEX.test("c e g")).toBe(true);
        expect(NOTES_REGEX.test("c4 eb g# bb")).toBe(true);
        expect(NOTES_REGEX.test("InvalidNote")).toBe(false);
        expect(NOTES_REGEX.test("<script>")).toBe(false);
        expect(NOTES_REGEX.test("C4 E4 123")).toBe(false);
    });

    test("parses bare note sequences from URL params into normalized fourth-octave notes", () => {
        const query = "?notes=c%20e%20g";
        const parsed = parsePresetFromUrlParams(query, defaultSettings);
        expect(parsed).not.toBeNull();
        expect(parsed?.baseNotes).toEqual(["C4", "E4", "G4"]);
    });

    test("preserves the major pentatonic scale used by the Chiptune factory preset", () => {
        const parsed = parsePresetFromUrlParams("?scale=majorPentatonic", defaultSettings);

        expect(parsed?.scaleType).toBe("majorPentatonic");
    });

    test("serializes settings to URLSearchParams with formatted numeric fields", () => {
        const params = serializePresetToUrlParams(defaultSettings);
        expect(params.get("bpm")).toBe("120");
        expect(params.get("seed")).toBe("123456789");
        expect(params.get("notes")).toBe("C4 E4 G4");
        expect(params.get("dir")).toBe("up");
        expect(params.get("int")).toBe("16n");
        expect(params.get("quant")).toBe("false");
        expect(params.get("gain")).toBe("0");
        expect(params.get("duty")).toBe("0.50");
        expect(params.get("loop")).toBe("2");
        expect(params.get("export")).toBe("tail");
        expect(params.get("tail-mode")).toBe("auto");
        expect(params.get("tail")).toBe("2.0");
    });

    test("round-trips and clamps reproducible random seeds", () => {
        expect(parsePresetFromUrlParams("?seed=42", defaultSettings)?.randomSeed).toBe(42);
        expect(parsePresetFromUrlParams("?seed=999999999999", defaultSettings)?.randomSeed).toBe(
            4294967295,
        );
        expect(hasPresetChanges(defaultSettings, { ...defaultSettings, randomSeed: 42 })).toBe(
            true,
        );
    });

    test("parses and clamps URL search parameters correctly", () => {
        const query =
            "?bpm=300&gain=-60&notes=F#4%20A4%20C#5&dir=downUpRepeat&int=8n&quant=true&root=F#&scale=minor&synth=fmSynth&harm=4.5&mod=25.0&shift=2&range=3&attack=0.25&decay=0.5&sustain=0.75&release=1.5&cutoff=8000&res=12.0&delay=0.4&reverb=0.6&loop=150&export=seamless&tail-mode=custom&tail=12";

        const parsed = parsePresetFromUrlParams(query, defaultSettings);
        expect(parsed).not.toBeNull();

        // Verify clamping
        expect(parsed?.bpm).toBe(240); // Clamped from 300
        expect(parsed?.postGain).toBe(-40); // Clamped from -60
        expect(parsed?.loopCount).toBe(100); // Clamped from 150
        expect(parsed?.offlineExportMode).toBe("seamless");
        expect(parsed?.offlineExportTailMode).toBe("custom");
        expect(parsed?.offlineExportTailSeconds).toBe(10);

        // Verify valid settings applied
        expect(parsed?.baseNotes).toEqual(["F#4", "A4", "C#5"]);
        expect(parsed?.direction).toBe("downUpRepeat");
        expect(parsed?.interval).toBe("8n");
        expect(parsed?.scaleQuantize).toBe(true);
        expect(parsed?.scaleRoot).toBe("F#");
        expect(parsed?.scaleType).toBe("minor");
        expect(parsed?.synthType).toBe("fmSynth");
        expect(parsed?.harmonicity).toBe(4.5);
        expect(parsed?.octaveShift).toBe(2);
        expect(parsed?.octaveRange).toBe(3);
        expect(parsed?.filterCutoff).toBe(8000);
    });

    test("safely handles unknown or invalid query parameters by applying defaults", () => {
        // Unknown synth, unknown waveform, unknown direction, and corrupted note inputs
        const query =
            "?synth=hyperSynth&wave=plasma&dir=zigzagPattern&notes=InvalidNote123&root=Z&scale=alienMode&bpm=invalidBpm&gate=-5&swing=10";

        const parsed = parsePresetFromUrlParams(query, defaultSettings);
        expect(parsed).not.toBeNull();

        expect(parsed?.synthType).toBe("synth");
        expect(parsed?.waveform).toBe("sine");
        expect(parsed?.direction).toBe("up");
        expect(parsed?.baseNotes).toEqual(["C4", "E4", "G4"]);
        expect(parsed?.scaleRoot).toBe("C");
        expect(parsed?.scaleType).toBe("major");
        expect(parsed?.bpm).toBe(120);
        expect(parsed?.gateRatio).toBe(0.05);
        expect(parsed?.swing).toBe(1.0);
    });

    test("returns null when no recognized preset keys are present", () => {
        expect(parsePresetFromUrlParams("?pwa=true", defaultSettings)).toBeNull();
        expect(parsePresetFromUrlParams("?unknown=value&foo=bar", defaultSettings)).toBeNull();
        expect(parsePresetFromUrlParams("", defaultSettings)).toBeNull();
    });

    test("hasPresetUrlParams correctly detects presence of recognized preset keys with valid values", () => {
        expect(hasPresetUrlParams("?bpm=140")).toBe(true);
        expect(hasPresetUrlParams("?bpm=120")).toBe(true);
        expect(hasPresetUrlParams("?synth=fmSynth")).toBe(true);
        expect(hasPresetUrlParams("?notes=C4%20E4%20G4")).toBe(true);
        expect(hasPresetUrlParams(new URLSearchParams("tail=2.5"))).toBe(true);
        expect(hasPresetUrlParams("?bpm=invalid")).toBe(false);
        expect(hasPresetUrlParams("?notes=invalidNote")).toBe(false);
        expect(hasPresetUrlParams("?bpm=invalid&notes=invalidNote")).toBe(false);
        expect(hasPresetUrlParams("?bpm=invalid&synth=fmSynth")).toBe(true);
        expect(hasPresetUrlParams("?pwa=true")).toBe(false);
        expect(hasPresetUrlParams("?unknown=123&foo=bar")).toBe(false);
        expect(hasPresetUrlParams("")).toBe(false);
        expect(hasPresetUrlParams(null)).toBe(false);
        expect(hasPresetUrlParams(undefined)).toBe(false);
    });

    test("hasPresetChanges detects differences accurately", () => {
        const copy = { ...defaultSettings };
        expect(hasPresetChanges(defaultSettings, copy)).toBe(false);

        // Note change
        expect(
            hasPresetChanges(defaultSettings, {
                ...defaultSettings,
                baseNotes: ["D4", "F4"],
            }),
        ).toBe(true);

        // BPM change
        expect(hasPresetChanges(defaultSettings, { ...defaultSettings, bpm: 130 })).toBe(true);

        // Float precision within epsilon
        expect(
            hasPresetChanges(defaultSettings, {
                ...defaultSettings,
                swing: 0.00000000001,
            }),
        ).toBe(false);

        // Waveform change
        expect(
            hasPresetChanges(defaultSettings, {
                ...defaultSettings,
                waveform: "square",
            }),
        ).toBe(true);

        // All scalar and numeric property change branches
        const keysToTest: (keyof typeof defaultSettings)[] = [
            "direction",
            "interval",
            "synthType",
            "waveform",
            "scaleRoot",
            "scaleType",
            "scaleQuantize",
            "bpm",
            "swing",
            "postGain",
            "harmonicity",
            "modulationIndex",
            "dutyCycle",
            "gateRatio",
            "octaveShift",
            "octaveRange",
            "envAttack",
            "envDecay",
            "envSustain",
            "envRelease",
            "filterCutoff",
            "filterResonance",
            "driveMix",
            "chorusMix",
            "autoPanMix",
            "delayMix",
            "reverbMix",
            "loopCount",
            "offlineExportMode",
            "offlineExportTailMode",
            "offlineExportTailSeconds",
        ];

        for (const key of keysToTest) {
            const val = defaultSettings[key];
            const modifiedVal =
                key === "offlineExportMode"
                    ? "seamless"
                    : key === "offlineExportTailMode"
                      ? "custom"
                      : typeof val === "number"
                        ? val + 1
                        : typeof val === "boolean"
                          ? !val
                          : `${String(val)}-diff`;

            expect(
                hasPresetChanges(defaultSettings, {
                    ...defaultSettings,
                    [key]: modifiedVal,
                }),
            ).toBe(true);
        }

        // Null / undefined objects check
        expect(hasPresetChanges(null as unknown as Record<string, unknown>, defaultSettings)).toBe(
            true,
        );
        expect(hasPresetChanges(defaultSettings, null as unknown as Record<string, unknown>)).toBe(
            true,
        );
    });

    test("serializes and parses new synths and studio effect parameters", () => {
        const customSettings = {
            ...defaultSettings,
            synthType: "monoSynth",
            driveMix: 0.65,
            chorusMix: 0.45,
            autoPanMix: 0.8,
        };

        const params = serializePresetToUrlParams(customSettings);
        expect(params.get("synth")).toBe("monoSynth");
        expect(params.get("drive")).toBe("0.65");
        expect(params.get("chorus")).toBe("0.45");
        expect(params.get("pan")).toBe("0.80");

        const parsed = parsePresetFromUrlParams(params, defaultSettings);
        expect(parsed?.synthType).toBe("monoSynth");
        expect(parsed?.driveMix).toBe(0.65);
        expect(parsed?.chorusMix).toBe(0.45);
        expect(parsed?.autoPanMix).toBe(0.8);
    });

    test("normalizes invalid export mode and tail URL values safely", () => {
        const parsed = parsePresetFromUrlParams(
            "?export=invalid&tail-mode=invalid&tail=not-a-number",
            defaultSettings,
        );
        expect(parsed).toBeNull();

        const parsedWithValidBpm = parsePresetFromUrlParams(
            "?bpm=140&export=invalid&tail-mode=invalid&tail=not-a-number",
            defaultSettings,
        );
        expect(parsedWithValidBpm).not.toBeNull();
        expect(parsedWithValidBpm?.bpm).toBe(140);
        expect(parsedWithValidBpm?.offlineExportMode).toBe("tail");
        expect(parsedWithValidBpm?.offlineExportTailMode).toBe("auto");
        expect(parsedWithValidBpm?.offlineExportTailSeconds).toBe(2);

        const customBaseline = { ...defaultSettings, offlineExportTailMode: "custom" as const };
        expect(
            parsePresetFromUrlParams("?bpm=140&tail-mode=invalid", customBaseline)
                ?.offlineExportTailMode,
        ).toBe("custom");
        expect(
            parsePresetFromUrlParams("?bpm=140&tail-mode=", defaultSettings)?.offlineExportTailMode,
        ).toBe("auto");
        expect(
            parsePresetFromUrlParams("?bpm=140&tail-mode=null", defaultSettings)
                ?.offlineExportTailMode,
        ).toBe("auto");
    });
});
