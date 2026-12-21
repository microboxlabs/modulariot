"use client";

import { useState } from "react";
import { ToggleSwitch } from "flowbite-react";
import { toast } from "sonner";
import ConfirmationModal from "@/features/common/components/confirmation-modal/confirmation-modal";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import InlineText from "./inline-text";
import { refusalText } from "./products-api";
import type { Product, UpdateProductRequest } from "./products.types";

type Save = (patch: Partial<UpdateProductRequest>) => Promise<unknown>;

/** The product's name, edited in the page title. */
export function ProductTitle({
  product,
  onSave,
  dict,
}: Readonly<{ product: Product; onSave: Save; dict: I18nRecord }>) {
  return (
    <InlineText
      value={product.name}
      placeholder={product.code}
      label={tr("inline.editName", dict)}
      errorText={tr("inline.saveError", dict)}
      required
      maxLength={80}
      onSave={(name) => onSave({ name })}
      textClassName="truncate text-2xl font-semibold leading-8 text-gray-900 dark:text-white"
    />
  );
}

/** The product's description, edited under the page title. */
export function ProductDescription({
  product,
  onSave,
  dict,
}: Readonly<{ product: Product; onSave: Save; dict: I18nRecord }>) {
  return (
    <InlineText
      value={product.description ?? ""}
      placeholder={tr("inline.addDescription", dict)}
      label={tr("inline.editDescription", dict)}
      errorText={tr("inline.saveError", dict)}
      multiline
      maxLength={500}
      onSave={(description) => onSave({ description: description || null })}
      className="max-w-3xl"
      textClassName="text-sm leading-5 text-gray-500 dark:text-gray-400"
    />
  );
}

/** Active or archived, switched in the header; archiving asks first. */
export function ProductStatusSwitch({
  product,
  onSave,
  dict,
}: Readonly<{ product: Product; onSave: Save; dict: I18nRecord }>) {
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const active = product.status === "ACTIVE";

  const change = async (status: Product["status"]) => {
    setSaving(true);
    try {
      await onSave({ status });
      toast.success(
        trDynamic(
          status === "ACTIVE" ? "status.activated" : "status.archived",
          dict,
          {
            name: product.name,
          }
        )
      );
      setConfirming(false);
    } catch (error) {
      toast.error(refusalText(error, tr("status.saveError", dict)));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="flex h-9 items-center rounded-lg border border-gray-200 bg-white px-3 dark:border-gray-700 dark:bg-gray-800">
        <ToggleSwitch
          checked={active}
          disabled={saving}
          sizing="sm"
          color="green"
          label={tr("status.active", dict)}
          aria-label={tr("status.toggle", dict)}
          onChange={(checked) => {
            if (checked) void change("ACTIVE");
            else setConfirming(true);
          }}
        />
      </div>
      <ConfirmationModal
        isOpen={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={() => void change("ARCHIVED")}
        title={tr("status.archiveTitle", dict, { name: product.name })}
        description={tr("status.archiveBody", dict)}
        confirmLabel={tr("status.archive", dict)}
        variant="warning"
        isProcessing={saving}
      />
    </>
  );
}
