"use client";

import { useMemo, useState } from "react";
import { Badge, Button } from "flowbite-react";
import {
  HiOutlineArrowRight,
  HiOutlineClock,
  HiOutlineCube,
  HiOutlineOfficeBuilding,
  HiOutlinePlus,
  HiOutlineShare,
} from "react-icons/hi";
import BaseTable, {
  type BaseTableColumn,
} from "@/features/common/components/base-table/base-table";
import { KpiStat } from "@/features/common/components/kpi-stat";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import DataShareDetailModal from "./data-share-detail-modal";
import DataShareEditor from "./data-share-editor";
import {
  formatDate,
  ORIGIN_COLORS,
  scopeLabel,
  STATUS_COLORS,
} from "./data-sharing";
import OrgCombobox from "./org-combobox";
import type { DataShare } from "./platform.types";
import { usePlatformDataShares } from "./use-platform-data-shares";

interface DataSharingSectionProps {
  readonly dict: I18nRecord;
  /** The whole dictionary, for the table's own words. */
  readonly rootDict: I18nRecord;
  readonly lang: string;
}

/**
 * Which organization sees which other organization's GPS data. Only platform
 * owners create or revoke a share; organizations never pass on what they
 * receive.
 */
export default function DataSharingSection({
  dict,
  rootDict,
  lang,
}: Readonly<DataSharingSectionProps>) {
  const { shares, orgs, figures, isLoading, error, create, revoke } =
    usePlatformDataShares();
  const [org, setOrg] = useState("");
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const orgList = useMemo(
    () => [...orgs.values()].sort((a, b) => a.name.localeCompare(b.name)),
    [orgs]
  );
  const orgName = (slug: string) => orgs.get(slug)?.name ?? slug;
  const [shown, setShown] = useState<number | null>(null);

  // The organization filter matches either side of a share; the other
  // filters are the table's own headers.
  const visible = useMemo(
    () =>
      shares.filter((s) => !org || s.sourceOrg === org || s.targetOrg === org),
    [shares, org]
  );

  const columns: BaseTableColumn<DataShare>[] = [
    {
      key: "source",
      label: tr("table.source", dict),
      filter: "search",
      value: (share) => orgName(share.sourceOrg),
      render: (share) => (
        <span className="text-gray-900 dark:text-white">
          {orgName(share.sourceOrg)}
        </span>
      ),
    },
    {
      key: "target",
      label: tr("table.target", dict),
      filter: "search",
      value: (share) => orgName(share.targetOrg),
      render: (share) => (
        <span className="flex items-center gap-2 text-gray-900 dark:text-white">
          <HiOutlineArrowRight className="h-4 w-4 shrink-0 text-gray-400" />
          {orgName(share.targetOrg)}
        </span>
      ),
    },
    {
      key: "scope",
      label: tr("table.scope", dict),
      filter: "options",
      value: (share) => trDynamic(`scope.${share.scope}`, dict),
      render: (share) => scopeLabel(share, dict, lang),
    },
    {
      key: "origin",
      label: tr("table.origin", dict),
      filter: "options",
      value: (share) => trDynamic(`origin.${share.origin}`, dict),
      render: (share) => (
        <Badge color={ORIGIN_COLORS[share.origin]} className="w-fit">
          {trDynamic(`origin.${share.origin}`, dict)}
        </Badge>
      ),
    },
    {
      key: "validity",
      label: tr("table.validity", dict),
      filter: "date",
      value: (share) => share.validFrom,
      render: (share) => (
        <span className="whitespace-nowrap">
          {formatDate(share.validFrom, lang)} –{" "}
          {formatDate(share.validTo, lang) ?? tr("noEnd", dict)}
        </span>
      ),
    },
    {
      key: "status",
      label: tr("table.status", dict),
      filter: "options",
      value: (share) => trDynamic(`status.${share.status}`, dict),
      render: (share) => (
        <Badge color={STATUS_COLORS[share.status]} className="w-fit">
          {trDynamic(`status.${share.status}`, dict)}
        </Badge>
      ),
    },
  ];

  if (creating) {
    return (
      <DataShareEditor
        dict={dict}
        lang={lang}
        orgs={orgs}
        shares={shares}
        onCancel={() => setCreating(false)}
        onCreate={create}
      />
    );
  }

  const openShare = shares.find((s) => s.id === openId) ?? null;

  return (
    <section className="flex flex-col gap-4 rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <HiOutlineShare className="h-5 w-5 text-blue-500" />
            <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
              {tr("title", dict)}
            </h2>
          </div>
          <p className="mt-1 max-w-3xl text-sm text-gray-500 dark:text-gray-400">
            {tr("description", dict)}
          </p>
        </div>
        <Button color="blue" size="sm" onClick={() => setCreating(true)}>
          <HiOutlinePlus className="mr-2 h-4 w-4" />
          {tr("create", dict)}
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <KpiStat
          icon={{ icon: HiOutlineShare }}
          title={{ text: tr("kpi.active", dict), className: "text-xs" }}
          value={{ text: figures.active, className: "text-2xl" }}
          variant="horizontal"
        />
        <KpiStat
          icon={{ icon: HiOutlineOfficeBuilding }}
          title={{ text: tr("kpi.organizations", dict), className: "text-xs" }}
          value={{ text: figures.organizations, className: "text-2xl" }}
          variant="horizontal"
        />
        <KpiStat
          icon={{ icon: HiOutlineCube }}
          title={{ text: tr("kpi.assets", dict), className: "text-xs" }}
          value={{ text: figures.assets, className: "text-2xl" }}
          variant="horizontal"
        />
        <KpiStat
          icon={{ icon: HiOutlineClock }}
          title={{ text: tr("kpi.endingSoon", dict), className: "text-xs" }}
          value={{ text: figures.endingSoon, className: "text-2xl" }}
          variant="horizontal"
        />
      </div>

      <div className="max-w-md">
        <OrgCombobox
          id="sharing-org-filter"
          orgs={orgList}
          value={org}
          onChange={setOrg}
          placeholder={tr("filters.org", dict)}
          clearable
          dict={dict}
          lang={lang}
        />
      </div>

      {error && (
        <p className="text-sm text-red-600 dark:text-red-400">
          {error.status === 503
            ? tr("unavailable", dict)
            : tr("loadError", dict)}
        </p>
      )}

      <div className="flex flex-col gap-2">
        <BaseTable
          label={tr("title", dict)}
          columns={columns}
          rows={visible}
          rowKey={(share) => share.id}
          dictionary={rootDict}
          loading={isLoading}
          emptyLabel={
            shares.length > 0
              ? tr("emptyFiltered.title", dict)
              : tr("emptyNone.title", dict)
          }
          onRowClick={(share) => setOpenId(share.id)}
          onVisibleRowsChange={(rows) => setShown(rows.length)}
          actions={{
            label: tr("table.open", dict),
            render: (share) => (
              <button
                type="button"
                onClick={() => setOpenId(share.id)}
                className="font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                {tr("table.open", dict)}
              </button>
            ),
          }}
        />
        {!isLoading && visible.length > 0 && (
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {tr("count", dict, {
              shown: String(shown ?? visible.length),
              total: String(shares.length),
            })}
          </p>
        )}
      </div>

      <DataShareDetailModal
        dict={dict}
        lang={lang}
        share={openShare}
        orgs={orgs}
        onClose={() => setOpenId(null)}
        onRevoke={revoke}
      />
    </section>
  );
}
