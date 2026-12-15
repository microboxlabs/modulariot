import { KanbanBoard, KanbanBoardTask } from "../types/common.types";

export function transformBoardsToTableData(
  boards: readonly KanbanBoard[]
): KanbanBoardTask[] {
  return boards.reduce<KanbanBoardTask[]>((acc, board) => {
    return [
      ...acc,
      ...board.tasks.map((task) => ({ ...task, title: board.title })),
    ];
  }, []);
}
