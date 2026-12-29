import { act, useState } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { useEarlyInput } from "./use-early-input";

function NameForm() {
  const [name, setName] = useState("");
  const keepEarlyName = useEarlyInput(setName);
  return <form><input ref={keepEarlyName} aria-label="Your name" value={name} onChange={(event) => setName(event.target.value)} /><button disabled={!name}>Join</button></form>;
}

describe("useEarlyInput", () => {
  afterEach(() => { document.body.innerHTML = ""; });

  async function hydrateAfterTyping(text: string) {
    const container = document.createElement("div");
    document.body.append(container);
    container.innerHTML = renderToString(<NameForm />);
    const field = container.querySelector("input")!;
    field.value = text;
    await act(async () => { hydrateRoot(container, <NameForm />); });
    return { field, button: container.querySelector("button")! };
  }

  it("keeps a name typed before the page was ready", async () => {
    const { field, button } = await hydrateAfterTyping("Bea");
    expect(field.value).toBe("Bea");
    expect(button.disabled).toBe(false);
  });

  it("changes nothing for an empty field", async () => {
    const { button } = await hydrateAfterTyping("");
    expect(button.disabled).toBe(true);
  });
});
