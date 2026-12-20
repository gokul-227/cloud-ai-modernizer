import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Dialog } from "./Dialog";

const showModal = vi.fn(function (this: HTMLDialogElement) { this.setAttribute("open", ""); });
const close = vi.fn(function (this: HTMLDialogElement) { this.removeAttribute("open"); this.dispatchEvent(new Event("close")); });
Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value: showModal });
Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value: close });

afterEach(() => { cleanup(); showModal.mockClear(); close.mockClear(); });

it("traps tab focus and restores focus after closing", () => {
  render(<Dialog title="Example" trigger={open => <button onClick={open}>Open</button>}>
    {dismiss => <button onClick={dismiss}>Save</button>}
  </Dialog>);
  const trigger = screen.getByRole("button", { name: "Open" });
  trigger.focus();
  fireEvent.click(trigger);
  const closeButton = screen.getByRole("button", { name: "Close" });
  closeButton.focus();
  fireEvent.keyDown(closeButton, { key: "Tab", shiftKey: true });
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Save" }));
  fireEvent.keyDown(screen.getByRole("button", { name: "Save" }), { key: "Tab" });
  expect(document.activeElement).toBe(closeButton);
  fireEvent.click(closeButton);
  expect(document.activeElement).toBe(trigger);
});

it("closes on Escape and returns focus to the trigger", () => {
  render(<Dialog title="Example" trigger={open => <button onClick={open}>Open</button>}>
    {dismiss => <button onClick={dismiss}>Save</button>}
  </Dialog>);
  const trigger = screen.getByRole("button", { name: "Open" });
  trigger.focus();
  fireEvent.click(trigger);
  const dialog = screen.getByRole("dialog");
  fireEvent(dialog, new Event("cancel", { bubbles: false, cancelable: true }));
  expect(dialog.hasAttribute("open")).toBe(false);
  expect(close).toHaveBeenCalledOnce();
});

it("skips hidden and inert controls at the focus boundary", () => {
  render(<Dialog title="Test" trigger={open=><button onClick={open}>Open</button>}>
    {()=> <><button>Visible</button><input type="hidden"/><div hidden><button>Hidden</button></div></>}
  </Dialog>);
  fireEvent.click(screen.getByText("Open"));
  const button=screen.getByText("Visible");
  button.focus();
  fireEvent.keyDown(button,{key:"Tab"});
  expect(document.activeElement).toBe(screen.getByLabelText("Close"));
});
