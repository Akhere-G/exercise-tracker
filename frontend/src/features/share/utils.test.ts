import { afterEach, describe, expect, it, vi } from "vitest";
import { shareText } from "./utils";

const payload = { text: "Push day · Monday", title: "Push day" };

function stubNavigator(overrides: Partial<Navigator>) {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", {
    clipboard: { writeText },
    ...overrides,
  });
  return writeText;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("shareText", () => {
  it("opens the share sheet when the device has one", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    const writeText = stubNavigator({ canShare: () => true, share });

    expect(await shareText(payload)).toBe("share");
    expect(share).toHaveBeenCalledWith(payload);
    expect(writeText).not.toHaveBeenCalled();
  });

  it("does nothing more when the user closes the share sheet", async () => {
    const share = vi
      .fn()
      .mockRejectedValue(new DOMException("closed", "AbortError"));
    const writeText = stubNavigator({ canShare: () => true, share });

    expect(await shareText(payload)).toBe("cancelled");
    expect(writeText).not.toHaveBeenCalled();
  });

  it("copies the text when sharing is unsupported or fails", async () => {
    const writeText = stubNavigator({});
    expect(await shareText(payload)).toBe("copy");
    expect(writeText).toHaveBeenCalledWith(payload.text);

    const failing = stubNavigator({
      canShare: () => true,
      share: vi
        .fn()
        .mockRejectedValue(new DOMException("no", "NotAllowedError")),
    });
    expect(await shareText(payload)).toBe("copy");
    expect(failing).toHaveBeenCalledWith(payload.text);
  });
});
