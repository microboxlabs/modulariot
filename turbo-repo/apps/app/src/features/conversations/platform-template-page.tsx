"use client";

import { settingsCrumbs } from "@/features/common/components/Breadcrumb/settings-crumbs";
import { SectionHeader } from "@/features/layout/components/section-header/section-header";
import { useRouter } from "next/navigation";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import { isPlatformScope } from "@/features/common/platform-scope";
import { useOrgScopes } from "@/features/layout/components/secured-navbar/org-switcher/use-org-scopes";
import { useControlTowerAccess } from "@/features/symptoms/maintainer/maintainer-api";
import { MUTED } from "@/features/symptoms/maintainer/ui/card";
import {
  useConversationTemplate,
  useConversationTemplates,
} from "./conversations-api";
import {
  NEW_TEMPLATE,
  PLATFORM_TEMPLATES_PAGE,
  platformTemplateHref,
} from "./platform-templates-catalog";
import { TemplateEditor } from "./template-editor";

/**
 * Comunicaciones › Plantillas › one template, or `NEW_TEMPLATE` to create one. The platform scope edits the
 * platform's templates. An organization edits its own and reads the platform's.
 */
export default function PlatformTemplatePage({
  templateKey,
  dict,
  lang,
}: Readonly<{ templateKey: string; dict: I18nRecord; lang: string }>) {
  const d = dict?.communications as I18nRecord;
  const router = useRouter();
  const { activeOrg } = useOrgScopes();
  const { canMaintain, loaded } = useControlTowerAccess();
  const platformScope = isPlatformScope(activeOrg?.slug);
  const isNew = templateKey === NEW_TEMPLATE;
  const { data: template, error: templateError } = useConversationTemplate(
    isNew ? null : templateKey
  );
  // Saving is create-or-replace: a new template waits for the taken keys.
  const { data: all, error: listError } = useConversationTemplates(isNew);
  const error = isNew ? listError : templateError;
  const backHref = `/${lang}${PLATFORM_TEMPLATES_PAGE}`;
  const ready =
    (isNew ? all !== undefined : template) && (platformScope || loaded);
  const own = isNew || template?.owner === "organization";
  const readOnly = !platformScope && !(own && canMaintain);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden">
      <SectionHeader
        path={settingsCrumbs(
          "communications",
          dict?.breadcrumb as I18nRecord,
          backHref,
          isNew ? tr("newTemplate", d) : template?.name
        )}
        breadcrumbDict={dict?.breadcrumb as I18nRecord}
      />
      <div className="min-h-0 flex-1 overflow-y-auto dark:bg-gray-900">
        {error && (
          <p
            role="alert"
            className="mx-auto max-w-screen-2xl px-4 pt-3 text-sm text-red-600 dark:text-red-400"
          >
            {tr("loadFailed", d)}
          </p>
        )}
        {!ready && !error && (
          <p className={`mx-auto max-w-screen-2xl px-4 pt-3 text-sm ${MUTED}`}>
            {tr("loading", d)}
          </p>
        )}
        {ready && (
          <TemplateEditor
            key={template?.version ?? templateKey}
            template={template ?? null}
            readOnly={readOnly}
            organization={!platformScope && own}
            takenKeys={(all ?? []).map((t) => t.key)}
            lang={lang}
            d={d}
            backHref={backHref}
            onSaved={(saved) => {
              if (isNew) router.replace(platformTemplateHref(lang, saved.key));
            }}
          />
        )}
      </div>
    </div>
  );
}
