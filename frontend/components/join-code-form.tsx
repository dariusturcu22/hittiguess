"use client";

import { useEffect, useRef, type FormEvent, type ReactNode, type SyntheticEvent } from "react";
import { Loader2 } from "lucide-react";

import { JOIN_CODE_LENGTH, isCompleteJoinCode, normalizeJoinCode } from "@/lib/join-code";
import "./join-code-form.css";

const PRECISE_POINTER_MEDIA_QUERY = "(pointer: fine)";
const TILE_POSITIONS = Array.from({ length: JOIN_CODE_LENGTH }, (_, position) => position);

/** The letters of a code in their boxes. Assistive technology reads the field or the label instead. */
export function JoinCodeTiles({ code, hasError = false }: { code: string; hasError?: boolean }) {
  const activePosition = Math.min(code.length, JOIN_CODE_LENGTH - 1);
  return (
    <span aria-hidden="true" className="join-code-tiles" data-error={hasError || undefined}>
      {TILE_POSITIONS.map((position) => {
        const letter = code.charAt(position);
        return (
          <span key={position} className="join-code-tile" data-active={position === activePosition || undefined}>
            {letter || <span className="join-code-caret" />}
          </span>
        );
      })}
    </span>
  );
}

interface JoinCodeFormProps {
  code: string;
  error: string;
  isJoining?: boolean;
  onCodeChange: (code: string) => void;
  onSubmit: (code: string) => void;
  children?: ReactNode;
}

/**
 * One text field covers the four boxes, so typing, pasting, deleting and code suggestions behave
 * as in any other field and a screen reader meets a single field.
 */
export function JoinCodeForm({ code, error, isJoining = false, onCodeChange, onSubmit, children }: JoinCodeFormProps) {
  const inputReference = useRef<HTMLInputElement>(null);

  // The page shows before it can react, so letters typed that early are passed on here.
  const firstRenderReference = useRef({ code, onCodeChange });
  useEffect(() => {
    const firstRender = firstRenderReference.current;
    const earlyCode = normalizeJoinCode(inputReference.current?.value ?? "");
    if (earlyCode && earlyCode !== firstRender.code) firstRender.onCodeChange(earlyCode);
  }, []);

  // On a touch screen the keyboard would cover half of the page before the player asks for it.
  useEffect(() => {
    if (window.matchMedia?.(PRECISE_POINTER_MEDIA_QUERY).matches) inputReference.current?.focus();
  }, []);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (isJoining) return;
    if (!isCompleteJoinCode(code)) {
      inputReference.current?.focus();
      return;
    }
    onSubmit(code);
  }

  // The boxes cannot show a caret between two letters, so it stays behind the last one.
  function keepCaretAtEnd(event: SyntheticEvent<HTMLInputElement>) {
    const { value, selectionStart, selectionEnd } = event.currentTarget;
    const isEverythingSelected = selectionStart === 0 && selectionEnd === value.length;
    if (!isEverythingSelected && selectionEnd !== value.length) {
      event.currentTarget.setSelectionRange(value.length, value.length);
    }
  }

  return (
    <form onSubmit={submit} className="join-code-form">
      <div className="join-code-field">
        <JoinCodeTiles code={code} hasError={Boolean(error)} />
        <input
          ref={inputReference}
          aria-label="Game code"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "join-code-error" : undefined}
          type="text"
          inputMode="text"
          enterKeyHint="go"
          autoCapitalize="characters"
          autoComplete="one-time-code"
          autoCorrect="off"
          spellCheck={false}
          data-large-text=""
          value={code}
          onChange={(event) => onCodeChange(normalizeJoinCode(event.target.value))}
          onSelect={keepCaretAtEnd}
          className="join-code-input"
        />
      </div>
      {error ? <p id="join-code-error" role="alert" className="join-code-error">{error}</p> : null}
      <button type="submit" disabled={isJoining} className="play-button play-button-primary">
        {isJoining ? <Loader2 className="size-5 animate-spin" aria-hidden="true" /> : null}
        Join game
      </button>
      {children}
    </form>
  );
}
