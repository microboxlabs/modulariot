"use client";

import { useMemo } from "react";
import useSWRInfinite from "swr/infinite";
import fetcher from "@/features/common/providers/fetcher";
import type { FetcherError } from "@/features/common/providers/fetcher.types";
import type {
  KanbanBoard,
  KanbanBoardTask,
  KanbanBoardTaskResponse,
} from "../types/common.types";

export const TASK_PAGE_SIZE = 50;

/** What the tasks are asked for: the board's columns and the page's filters. */
export interface TaskPagesQuery {
  readonly columns: readonly string[];
  readonly showFinished: boolean;
  readonly params: string;
}

function taskPageKey(
  { columns, showFinished, params }: TaskPagesQuery,
  index: number
): string {
  const columnQuery = columns.map((column) => `columns=${column}`).join("&");
  return `/app/api/task/mytasks?${columnQuery}&from=${index * TASK_PAGE_SIZE}&size=${TASK_PAGE_SIZE}&showFinished=${showFinished}&${params}`;
}

/**
 * The pages' tasks as the table's rows, each under its board's stage, and
 * once: a task can move to another page between two requests.
 */
export function taskRows(
  pages: readonly KanbanBoardTaskResponse[],
  boards: readonly KanbanBoard[]
): KanbanBoardTask[] {
  const seen = new Set<string>();
  const rows: KanbanBoardTask[] = [];
  for (const page of pages) {
    for (const board of boards) {
      const keys = [board.title, board.title2, board.title3];
      for (const key of keys) {
        for (const task of (key && page.data[key]?.tasks) || []) {
          if (seen.has(task.id)) continue;
          seen.add(task.id);
          rows.push({ ...task, title: board.title });
        }
      }
    }
  }
  return rows;
}

/**
 * The table's tasks, a page at a time: `loadMore` asks for the next one as
 * the table scrolls. Nothing is asked for without `enabled`.
 */
export function useTaskPages(
  query: TaskPagesQuery,
  boards: readonly KanbanBoard[],
  enabled: boolean
) {
  const { data, error, isLoading, size, setSize } = useSWRInfinite<
    KanbanBoardTaskResponse,
    FetcherError
  >((index, previous: KanbanBoardTaskResponse | null) => {
    if (!enabled) return null;
    if (previous && index * TASK_PAGE_SIZE >= previous.total) return null;
    return taskPageKey(query, index);
  }, fetcher);

  const rows = useMemo(() => taskRows(data ?? [], boards), [data, boards]);
  const loadingMore =
    !isLoading && !error && size > 0 && !!data && data[size - 1] === undefined;
  const total = data?.at(-1)?.total ?? 0;

  return {
    rows,
    error,
    isLoading,
    loadingMore,
    loadMore: () => {
      if (!isLoading && !loadingMore && size * TASK_PAGE_SIZE < total) {
        void setSize(size + 1);
      }
    },
  };
}
