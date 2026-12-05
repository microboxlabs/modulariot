"use client";

import { useState } from "react";
import { Button, TextInput } from "flowbite-react";
import { HiPlus, HiX } from "react-icons/hi";
import { toast } from "sonner";
import { twMerge } from "tailwind-merge";
import ConfirmationModal from "@/features/common/components/confirmation-modal/confirmation-modal";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import { refusalText } from "./products-api";
import {
  definitionsProblem,
  keyFromName,
  toDefinitions,
  type DefinitionKind,
  type DefinitionRow,
} from "./products-form";
import type { Product, UpdateProductRequest } from "./products.types";
import { ErrorText, Panel } from "./products-ui";

let nextId = 0;
function newId(): string {
  nextId += 1;
  return `definition-${nextId}`;
}

export function rowsOf(
  definitions: readonly { key: string; name: string; unit?: string | null }[]
): DefinitionRow[] {
  return definitions.map((definition) => ({
    id: newId(),
    key: definition.key,
    name: definition.name,
    unit: definition.unit ?? "",
    saved: true,
    removed: false,
  }));
}

function emptyRow(): DefinitionRow {
  return {
    id: newId(),
    key: "",
    name: "",
    unit: "",
    saved: false,
    removed: false,
  };
}

/** A name change also renames a new row's key while the key still follows the name. */
export function renamed(row: DefinitionRow, name: string): DefinitionRow {
  const follows = !row.saved && row.key === keyFromName(row.name);
  return { ...row, name, key: follows ? keyFromName(name) : row.key };
}

interface DefinitionsTabProps {
  readonly product: Product;
  readonly onSave: (patch: Partial<UpdateProductRequest>) => Promise<unknown>;
  /** `pages.userSettings.products` subtree. */
  readonly dict: I18nRecord;
}

/** The product's limits and features: the vocabulary its plans are written in. */
export default function DefinitionsTab({
  product,
  onSave,
  dict: productsDict,
}: DefinitionsTabProps) {
  const dict = (productsDict?.definitions as I18nRecord) ?? {};
  const [limits, setLimits] = useState(() => rowsOf(product.limitDefinitions));
  const [features, setFeatures] = useState(() =>
    rowsOf(product.featureDefinitions)
  );
  const [problem, setProblem] = useState<ReturnType<
    typeof definitionsProblem
  > | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);

  const result = toDefinitions(limits, features);
  const dirty =
    !result.ok ||
    JSON.stringify(result.value.limitDefinitions) !==
      JSON.stringify(product.limitDefinitions) ||
    JSON.stringify(result.value.featureDefinitions) !==
      JSON.stringify(product.featureDefinitions);
  const removed = [...limits, ...features].filter(
    (row) => row.saved && row.removed
  );

  const discard = () => {
    setLimits(rowsOf(product.limitDefinitions));
    setFeatures(rowsOf(product.featureDefinitions));
    setProblem(null);
    setRefusal(null);
  };

  const save = async () => {
    setRefusal(null);
    if (!result.ok) {
      setProblem(definitionsProblem(result.error));
      return;
    }
    setProblem(null);
    setSaving(true);
    try {
      await onSave(result.value);
      setLimits(rowsOf(result.value.limitDefinitions));
      setFeatures(rowsOf(result.value.featureDefinitions));
      setConfirming(false);
      toast.success(tr("saved", dict));
    } catch (error) {
      setConfirming(false);
      setRefusal(refusalText(error, tr("saveError", dict)));
    } finally {
      setSaving(false);
    }
  };

  const requestSave = () => {
    if (!result.ok) {
      setProblem(definitionsProblem(result.error));
      return;
    }
    if (removed.length > 0) setConfirming(true);
    else void save();
  };

  const problemText = problem
    ? trDynamic(`errors.${problem.problem}`, dict, {
        kind: trDynamic(`kinds.${problem.kind}`, dict),
        row: String(problem.row + 1),
      })
    : null;

  return (
    <div className="flex flex-col gap-4">
      <DefinitionsPanel
        kind="limits"
        rows={limits}
        onRows={setLimits}
        problemRow={problem?.kind === "limits" ? problem.row : null}
        disabled={saving}
        dict={dict}
      />
      <DefinitionsPanel
        kind="features"
        rows={features}
        onRows={setFeatures}
        problemRow={problem?.kind === "features" ? problem.row : null}
        disabled={saving}
        dict={dict}
      />
      {(problemText || refusal) && (
        <div className="flex flex-col gap-1">
          {problemText && <ErrorText>{problemText}</ErrorText>}
          {refusal && <ErrorText>{refusal}</ErrorText>}
        </div>
      )}
      {dirty && (
        <div className="sticky bottom-0 z-20 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 shadow-sm dark:border-blue-900 dark:bg-gray-800">
          <p className="text-sm text-blue-900 dark:text-blue-200">
            {tr("unsaved", dict)}
          </p>
          <div className="flex gap-2">
            <Button size="sm" color="light" disabled={saving} onClick={discard}>
              {tr("discard", dict)}
            </Button>
            <Button
              size="sm"
              color="blue"
              disabled={saving}
              onClick={requestSave}
            >
              {tr("save", dict)}
            </Button>
          </div>
        </div>
      )}
      <ConfirmationModal
        isOpen={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={() => void save()}
        title={tr("confirmTitle", dict, { count: String(removed.length) })}
        description={tr("confirmBody", dict, {
          plans: String(product.stats.offers),
          names: removed.map((row) => row.name).join(", "),
        })}
        confirmLabel={tr("confirm", dict)}
        variant="danger"
        isProcessing={saving}
      />
    </div>
  );
}

function DefinitionsPanel({
  kind,
  rows,
  onRows,
  problemRow,
  disabled,
  dict,
}: Readonly<{
  kind: DefinitionKind;
  rows: readonly DefinitionRow[];
  onRows: (rows: DefinitionRow[]) => void;
  problemRow: number | null;
  disabled: boolean;
  dict: I18nRecord;
}>) {
  const withUnit = kind === "limits";
  const grid = withUnit
    ? "sm:grid-cols-[11rem_minmax(0,1fr)_9rem_2.25rem]"
    : "sm:grid-cols-[11rem_minmax(0,1fr)_2.25rem]";
  const change = (id: string, next: (row: DefinitionRow) => DefinitionRow) =>
    onRows(rows.map((row) => (row.id === id ? next(row) : row)));
  const remove = (row: DefinitionRow) => {
    if (row.saved) change(row.id, (r) => ({ ...r, removed: true }));
    else onRows(rows.filter((r) => r.id !== row.id));
  };

  return (
    <Panel
      title={trDynamic(kind, dict)}
      actions={
        <Button
          size="xs"
          color="light"
          disabled={disabled}
          onClick={() => onRows([...rows, emptyRow()])}
        >
          <HiPlus className="mr-1 h-3.5 w-3.5" />
          {kind === "limits" ? tr("addLimit", dict) : tr("addFeature", dict)}
        </Button>
      }
    >
      <p className="-mt-2 mb-3 text-sm text-gray-500 dark:text-gray-400">
        {kind === "limits" ? tr("limitsHelp", dict) : tr("featuresHelp", dict)}
      </p>
      {rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-gray-200 px-4 py-6 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
          {kind === "limits"
            ? tr("emptyLimits", dict)
            : tr("emptyFeatures", dict)}
        </p>
      ) : (
        <div className="flex flex-col">
          <div
            aria-hidden
            className={`hidden gap-3 px-1 pb-1.5 text-xs font-medium text-gray-500 sm:grid dark:text-gray-400 ${grid}`}
          >
            <span>{tr("key", dict)}</span>
            <span>{tr("name", dict)}</span>
            {withUnit && <span>{tr("unit", dict)}</span>}
            <span />
          </div>
          <ul className="flex flex-col divide-y divide-gray-100 dark:divide-gray-700">
            {rows.map((row, index) => (
              <DefinitionItem
                key={row.id}
                kind={kind}
                row={row}
                grid={grid}
                invalid={problemRow === index}
                disabled={disabled}
                onChange={(next) => change(row.id, next)}
                onRemove={() => remove(row)}
                dict={dict}
              />
            ))}
          </ul>
          <p className="mt-2 text-xs text-gray-400 dark:text-gray-500">
            {tr("keyHelp", dict)}
          </p>
        </div>
      )}
    </Panel>
  );
}

function DefinitionItem({
  kind,
  row,
  grid,
  invalid,
  disabled,
  onChange,
  onRemove,
  dict,
}: Readonly<{
  kind: DefinitionKind;
  row: DefinitionRow;
  grid: string;
  invalid: boolean;
  disabled: boolean;
  onChange: (next: (row: DefinitionRow) => DefinitionRow) => void;
  onRemove: () => void;
  dict: I18nRecord;
}>) {
  const label = row.name || row.key || tr("newRow", dict);
  if (row.removed) {
    return (
      <li className="flex flex-wrap items-center justify-between gap-2 px-1 py-2.5">
        <span className="min-w-0 text-sm">
          <span className="text-gray-400 line-through dark:text-gray-500">
            {label}
          </span>
          <span className="ml-2 text-xs text-red-600 dark:text-red-400">
            {tr("removeWarning", dict)}
          </span>
        </span>
        <Button
          size="xs"
          color="light"
          disabled={disabled}
          onClick={() => onChange((r) => ({ ...r, removed: false }))}
        >
          {tr("undo", dict)}
        </Button>
      </li>
    );
  }
  const failure = invalid ? "failure" : undefined;
  return (
    <li
      className={twMerge(
        "grid grid-cols-[minmax(0,1fr)_7rem_2.25rem] items-center gap-x-3 gap-y-2 px-1 py-2",
        grid,
        invalid && "rounded-md bg-red-50/60 dark:bg-red-900/10"
      )}
    >
      {row.saved ? (
        <code
          className={twMerge(
            "order-2 truncate text-xs text-gray-500 sm:order-none dark:text-gray-400",
            kind === "features" && "col-span-3 sm:col-span-1"
          )}
        >
          {row.key}
        </code>
      ) : (
        <TextInput
          sizing="sm"
          aria-label={`${tr("key", dict)} ${label}`}
          value={row.key}
          maxLength={40}
          disabled={disabled}
          color={failure}
          className={twMerge(
            "order-2 font-mono sm:order-none",
            kind === "features" && "col-span-3 sm:col-span-1"
          )}
          onChange={(e) => onChange((r) => ({ ...r, key: e.target.value }))}
        />
      )}
      <TextInput
        sizing="sm"
        aria-label={`${tr("name", dict)} ${label}`}
        value={row.name}
        maxLength={80}
        disabled={disabled}
        color={failure}
        className="order-1 col-span-2 sm:order-none sm:col-span-1"
        onChange={(e) => onChange((r) => renamed(r, e.target.value))}
      />
      {kind === "limits" && (
        <TextInput
          sizing="sm"
          aria-label={`${tr("unit", dict)} ${label}`}
          placeholder={tr("unitPlaceholder", dict)}
          value={row.unit}
          maxLength={16}
          disabled={disabled}
          className="order-3 sm:order-none"
          onChange={(e) => onChange((r) => ({ ...r, unit: e.target.value }))}
        />
      )}
      <button
        type="button"
        aria-label={tr("remove", dict, { name: label })}
        title={tr("remove", dict, { name: label })}
        disabled={disabled}
        onClick={onRemove}
        className="order-1 flex h-8 w-8 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 sm:order-none dark:hover:bg-gray-700"
      >
        <HiX aria-hidden className="h-4 w-4" />
      </button>
    </li>
  );
}
