"use client";

import { useRef } from "react";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { GoToBentoButton } from "./go-to-bento-button";

/** How long the pointer rests on the button before the task's preview opens. */
const PREVIEW_DELAY_MS = 1000;

/** The task's button: it opens the task, and resting on it opens its preview. */
export function TaskOpenButton({
  taskId,
  dict,
  setSelectedTask,
}: Readonly<{
  taskId: string;
  dict: I18nRecord;
  setSelectedTask: (taskId: string | null) => void;
}>) {
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleMouseEnter = () => {
    hoverTimer.current = setTimeout(
      () => setSelectedTask(taskId),
      PREVIEW_DELAY_MS
    );
  };
  const handleMouseLeave = () => {
    if (hoverTimer.current) {
      clearTimeout(hoverTimer.current);
      hoverTimer.current = null;
    }
  };

  return (
    <GoToBentoButton
      taskId={taskId}
      dict={dict}
      handleMouseEnter={handleMouseEnter}
      handleMouseLeave={handleMouseLeave}
    />
  );
}
