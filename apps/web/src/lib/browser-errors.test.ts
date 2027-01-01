import { expect, it, vi } from "vitest";
import { watchErrors } from "./browser-errors";

it("reports only error categories and caps volume", () => {
  const send = vi.fn().mockResolvedValue(undefined);
  const stop = watchErrors(send);
  try {
    for (let i = 0; i < 10; i++)
      window.dispatchEvent(new ErrorEvent("error", { message: "private@example.test token code" }));
    expect(send).toHaveBeenCalledTimes(3);
    expect(JSON.stringify(send.mock.calls)).not.toMatch(/private|token|code/);
  } finally { stop(); }
});
