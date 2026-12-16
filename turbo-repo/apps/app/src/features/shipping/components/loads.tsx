import { useMemo } from "react";
import { Button } from "flowbite-react";
import Link from "next/link";
import BaseTable, {
  type BaseTableColumn,
} from "@/features/common/components/base-table/base-table";
import { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import { type TaskLoads, useLoadTable } from "../hooks/use-load-table";

type Load = NonNullable<TaskLoads["carga_json"]>[number];

function trackingHref(load: Load) {
  if (load.expedicion_codigo)
    return `/where-is-my-load?expeditionCode=${load.expedicion_codigo}`;
  if (load.expedicion_numero)
    return `/where-is-my-load?expeditionNumber=${load.expedicion_numero}`;
  return null;
}

function loadKey(load: Load, index: number) {
  return `${load.expedicion_codigo}-${load.expedicion_numero}-${index}`;
}

function withUnit(value: number | null, unit: string) {
  return value == null ? undefined : `${value} ${unit}`;
}

export default function Loads({
  trip_id,
  msg,
  dict,
}: {
  trip_id: string;
  msg: I18nRecord;
  dict: I18nRecord;
}) {
  const { data, error, isLoading } = useLoadTable(trip_id);
  const kanban = dict.kanban as I18nRecord;

  const rows = useMemo(
    () =>
      (data?.carga_json ?? []).map((load, index) => ({
        ...load,
        rowId: loadKey(load, index),
      })),
    [data]
  );

  const columns = useMemo<BaseTableColumn<Load & { rowId: string }>[]>(
    () => [
      {
        key: "code",
        label: tr("code", kanban),
        value: (load) => load.expedicion_codigo,
        filter: "search",
      },
      {
        key: "number",
        label: tr("expeditionNumber", kanban),
        value: (load) => load.expedicion_numero,
        filter: "search",
      },
      {
        key: "volume",
        label: tr("volume", kanban),
        value: (load) => load.volumen,
        render: (load) => withUnit(load.volumen, "m3"),
      },
      {
        key: "weight",
        label: tr("weight", kanban),
        value: (load) => load.peso,
        render: (load) => withUnit(load.peso, "Kg"),
      },
      {
        key: "packages",
        label: tr("loads", kanban),
        value: (load) => load.bultos,
      },
      {
        key: "tracking",
        label: tr("tracking", kanban),
        value: () => null,
        render: (load) => {
          const href = trackingHref(load);
          if (!href) return undefined;
          return (
            <Button
              size="md"
              as={Link}
              href={href}
              color="blue"
              className="w-fit whitespace-nowrap"
              theme={{ size: { md: "h-5 px-1 text-sm" } }}
            >
              {tr("wheres_my_load.wheres_my_load", msg)}
            </Button>
          );
        },
        sortable: false,
      },
    ],
    [kanban, msg]
  );

  return (
    <BaseTable
      striped
      label={tr("load_table", kanban)}
      columns={columns}
      rows={rows}
      rowKey={(row) => row.rowId}
      dictionary={msg}
      emptyLabel={tr("noLoads", kanban)}
      loading={isLoading}
      error={error?.message}
    />
  );
}
