import { ParamsWithLang } from "@/features/i18n/i18n.service.types";
import { TaskEditPageParams } from "./page.types";
import { auth } from "@/auth";
import {
  getFinishedWorkflowByInstanceId,
  getTaskById,
} from "@/features/common/providers/alfresco-api/alfresco-api.provider";
import { getDictionary } from "@/features/i18n/i18n.service";
import { redirect } from "next/navigation";
import { ExtendedTaskResponse } from "@/features/task-forms/components/task-form/task-form.types";
import { ErrorTripView } from "@/features/shipping/components/error-trip/error-trip-view";
import { TaskBentoForm } from "@/features/task-forms/components/task-bento-form/task-bento";
import { HiClipboardList } from "react-icons/hi";
import { SectionHeader } from "@/features/layout/components/section-header/section-header";
import { taskCrumbs } from "@/features/shipping/services/task-crumbs";
import { guardPage } from "@/features/auth/access/server-access";
import { ACCESS_RULES } from "@/features/auth/access/access-rules";

export default async function TaskEditPage(
  params: ParamsWithLang<TaskEditPageParams>
) {
  await guardPage(ACCESS_RULES.kanban, "/task/edit");
  const paramsResult = await params.params;
  const { lang, taskId } = paramsResult;

  try {
    const session = await auth();
    if (!session) {
      redirect(`/${lang}/sign-in`);
    }

    const [dictionaryTuple, taskResult] = await Promise.all([
      getDictionary(lang),
      getTaskById(session, paramsResult.taskId),
    ]);
    const [, _dictionary] = dictionaryTuple;

    let task = taskResult;
    if ((typeof task == "string" && task == "null") || task == null) {
      const taskResponse = await getFinishedWorkflowByInstanceId(
        session,
        taskId
      );

      if (taskResponse) {
        return (
          <div className="overflow-y-auto h-full">
            <SectionHeader
              path={taskCrumbs(
                taskResponse as ExtendedTaskResponse,
                lang,
                _dictionary.layout.secured.sidebar
              )}
              rootIcon={<HiClipboardList />}
            />
            <TaskBentoForm
              task={taskResponse as ExtendedTaskResponse}
              lang={lang}
              msg={_dictionary}
              session={session}
              user={session.user?.name ?? ""}
              active={false}
            />
          </div>
        );
      }
      return <ErrorTripView lang={lang} />;
    }

    return (
      <div className="h-full overflow-y-auto">
        <SectionHeader
          path={taskCrumbs(
            task as ExtendedTaskResponse,
            lang,
            _dictionary.layout.secured.sidebar
          )}
          rootIcon={<HiClipboardList />}
        />
        <TaskBentoForm
          task={task as ExtendedTaskResponse}
          lang={lang}
          msg={_dictionary}
          session={session}
          user={session.user?.name ?? ""}
        />
      </div>
    );
  } catch (e: any) {
    console.error(e);
    if (e?.status !== 401) {
      return <ErrorTripView lang={lang} />;
    }
  }
}
