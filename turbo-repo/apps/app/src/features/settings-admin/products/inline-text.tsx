"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { HiPencil } from "react-icons/hi";
import { toast } from "sonner";
import { twMerge } from "tailwind-merge";
import { refusalText } from "./products-api";

/** Wait for a second click before treating a click as "open". */
export const DOUBLE_CLICK_MS = 250;
export const LONG_PRESS_MS = 500;

interface InlineTextProps {
  readonly value: string;
  /** Shown, muted, while the value is empty. */
  readonly placeholder: string;
  /** Names the field for the pencil button and the input. */
  readonly label: string;
  /** Rejects to keep the old value; the refusal is shown in a toast. */
  readonly onSave: (next: string) => Promise<unknown>;
  readonly errorText: string;
  readonly multiline?: boolean;
  /** An empty value is not saved. */
  readonly required?: boolean;
  readonly maxLength: number;
  /** Type classes shared by the text and the input, so editing does not move the layout. */
  readonly textClassName: string;
  readonly className?: string;
  /** A single click on the text, for text inside a card or row that opens something. */
  readonly onActivate?: () => void;
}

/**
 * Text edited where it is shown: double click, long press or the pencil starts; Enter or leaving
 * the field saves, Escape cancels. Shift+Enter adds a line in a multiline field.
 */
export default function InlineText({
  value,
  placeholder,
  label,
  onSave,
  errorText,
  multiline = false,
  required = false,
  maxLength,
  textClassName,
  className,
  onActivate,
}: InlineTextProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [saving, setSaving] = useState(false);
  const [shown, setShown] = useState(value);
  const fieldRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const pencilRef = useRef<HTMLButtonElement>(null);
  const clickTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pressed = useRef(false);
  // Enter saves and unmounts the field; the blur that follows must not save again.
  const closed = useRef(false);
  const restoreFocus = useRef(false);

  useEffect(() => {
    if (!editing && !saving) setShown(value);
  }, [value, editing, saving]);

  useEffect(() => {
    if (editing) {
      fieldRef.current?.focus();
      fieldRef.current?.select();
    } else if (restoreFocus.current) {
      restoreFocus.current = false;
      pencilRef.current?.focus();
    }
  }, [editing]);

  useEffect(
    () => () => {
      if (clickTimer.current) clearTimeout(clickTimer.current);
      if (pressTimer.current) clearTimeout(pressTimer.current);
    },
    []
  );

  const start = () => {
    if (saving) return;
    if (clickTimer.current) clearTimeout(clickTimer.current);
    closed.current = false;
    setDraft(shown);
    setEditing(true);
  };

  const cancel = () => {
    closed.current = true;
    restoreFocus.current = true;
    setEditing(false);
  };

  const commit = async (fromKeyboard: boolean) => {
    if (closed.current) return;
    closed.current = true;
    restoreFocus.current = fromKeyboard;
    setEditing(false);
    const next = draft.trim();
    if (next === shown.trim() || (required && !next)) return;
    setShown(next);
    setSaving(true);
    try {
      await onSave(next);
    } catch (error) {
      setShown(value);
      toast.error(refusalText(error, errorText));
    } finally {
      setSaving(false);
    }
  };

  const clickText = (detail: number) => {
    if (pressed.current) {
      pressed.current = false;
      return;
    }
    if (!onActivate || detail > 1) return;
    if (detail === 0) {
      onActivate();
      return;
    }
    clickTimer.current = setTimeout(onActivate, DOUBLE_CLICK_MS);
  };

  const pressStart = (event: PointerEvent) => {
    if (event.pointerType === "mouse") return;
    pressed.current = false;
    pressTimer.current = setTimeout(() => {
      pressed.current = true;
      start();
    }, LONG_PRESS_MS);
  };

  const pressEnd = () => {
    if (pressTimer.current) clearTimeout(pressTimer.current);
  };

  if (editing) {
    const Field = multiline ? "textarea" : "input";
    return (
      <span className={twMerge("relative z-10 block min-w-0", className)}>
        <Field
          ref={fieldRef}
          aria-label={label}
          value={draft}
          maxLength={maxLength}
          rows={multiline ? 1 : undefined}
          placeholder={placeholder}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => void commit(false)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Escape") {
              e.preventDefault();
              cancel();
            } else if (e.key === "Enter" && !(multiline && e.shiftKey)) {
              e.preventDefault();
              void commit(true);
            }
          }}
          className={twMerge(
            "m-0 block min-w-0 max-w-full resize-none rounded-sm border-0 bg-transparent p-0 outline-none ring-2 ring-blue-500 ring-offset-2 ring-offset-white [field-sizing:content] focus:border-0 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:ring-offset-gray-800",
            multiline && "w-full",
            textClassName
          )}
        />
      </span>
    );
  }

  const empty = shown.trim() === "";
  return (
    <span
      className={twMerge(
        "group/inline relative z-10 flex min-w-0 max-w-full items-start gap-1",
        className
      )}
    >
      <button
        type="button"
        tabIndex={-1}
        onClick={(e) => clickText(e.detail)}
        onDoubleClick={start}
        onPointerDown={pressStart}
        onPointerUp={pressEnd}
        onPointerLeave={pressEnd}
        onPointerCancel={pressEnd}
        onContextMenu={(e) => {
          if (pressed.current) e.preventDefault();
        }}
        className={twMerge(
          "min-w-0 select-none text-left [-webkit-touch-callout:none]",
          onActivate ? "cursor-pointer" : "cursor-text",
          saving && "opacity-60",
          textClassName,
          empty && "italic text-gray-400 dark:text-gray-500"
        )}
      >
        {empty ? placeholder : shown}
      </button>
      <button
        ref={pencilRef}
        type="button"
        aria-label={label}
        title={label}
        onClick={start}
        aria-busy={saving || undefined}
        className="mt-0.5 shrink-0 rounded p-1 text-gray-400 opacity-0 transition-opacity hover:bg-gray-100 hover:text-gray-700 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 group-hover/inline:opacity-100 dark:hover:bg-gray-700 dark:hover:text-gray-200 [@media(hover:none)]:opacity-60"
      >
        <HiPencil aria-hidden className="h-3.5 w-3.5" />
      </button>
    </span>
  );
}
