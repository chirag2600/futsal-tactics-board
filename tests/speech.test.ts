import { describe, expect, it } from "vitest";
import { listen, speechErrorMessage, speechSupported, VOICE_LANGUAGES, type Recognizer } from "../src/ai/speech";

class FakeRecognizer implements Recognizer {
  static last: FakeRecognizer;
  lang = "";
  interimResults = false;
  continuous = true;
  maxAlternatives = 5;
  started = false;
  onresult: Recognizer["onresult"] = null;
  onerror: Recognizer["onerror"] = null;
  onend: Recognizer["onend"] = null;
  constructor() {
    FakeRecognizer.last = this;
  }
  start() {
    this.started = true;
  }
  stop() {
    this.onend?.();
  }
  abort() {}
  say(parts: [string, boolean][]) {
    const results = parts.map(([transcript, isFinal]) => Object.assign([{ transcript }], { isFinal }));
    this.onresult?.({ resultIndex: 0, results });
  }
}

describe("voice input", () => {
  const win = { webkitSpeechRecognition: FakeRecognizer };

  it("detects support", () => {
    expect(speechSupported(win)).toBe(true);
    expect(speechSupported({})).toBe(false);
  });

  it("listens in the chosen language and hands over the final text", () => {
    const partials: string[] = [];
    let final = "";
    let ended = false;
    listen("hi-IN", { onPartial: (t) => partials.push(t), onFinal: (t) => (final = t), onError: () => {}, onEnd: () => (ended = true) }, win);
    const rec = FakeRecognizer.last;
    expect(rec.lang).toBe("hi-IN");
    expect(rec.started).toBe(true);
    rec.say([["पिवट को", false]]);
    rec.say([["पिवट को बॉक्स में भेजो", true]]);
    rec.stop();
    expect(partials[0]).toBe("पिवट को");
    expect(final).toBe("पिवट को बॉक्स में भेजो");
    expect(ended).toBe(true);
  });

  it("reports a plain message when the browser has no speech support", () => {
    let error = "";
    listen("en-IN", { onPartial: () => {}, onFinal: () => {}, onError: (e) => (error = e), onEnd: () => {} }, {});
    expect(error).toMatch(/Chrome, Edge or Safari/);
  });

  it("explains errors and stays quiet on a deliberate stop", () => {
    expect(speechErrorMessage("not-allowed")).toMatch(/blocked/);
    expect(speechErrorMessage("aborted")).toBe("");
  });

  it("offers Indian and European languages", () => {
    const codes = VOICE_LANGUAGES.map((l) => l.code);
    expect(codes).toEqual(expect.arrayContaining(["en-IN", "hi-IN", "mr-IN", "pt-BR", "nl-BE"]));
  });
});
