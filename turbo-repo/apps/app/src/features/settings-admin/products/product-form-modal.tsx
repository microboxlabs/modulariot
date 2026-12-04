"use client";

import { useState } from "react";
import { Label, Select, Textarea, TextInput } from "flowbite-react";
import { toast } from "sonner";
import FormModal from "@/features/common/components/form-modal/form-modal";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import {
  toCreateProduct,
  toUpdateProduct,
  type ProductDraft,
  type ProductDraftError,
} from "./products-form";
import { refusalText } from "./products-api";
import type {
  CreateProductRequest,
  Product,
  ProductStatus,
  UpdateProductRequest,
} from "./products.types";
import { ErrorText } from "./products-ui";

const EMPTY: ProductDraft = {
  code: "",
  name: "",
  description: "",
  status: "ACTIVE",
};

function draftOf(product: Product | null): ProductDraft {
  if (!product) return EMPTY;
  return {
    code: product.code,
    name: product.name,
    description: product.description ?? "",
    status: product.status,
  };
}

interface ProductFormModalProps {
  readonly show: boolean;
  /** The product being edited; null creates one. */
  readonly editing: Product | null;
  readonly onClose: () => void;
  readonly onCreate: (request: CreateProductRequest) => Promise<Product>;
  readonly onUpdate: (
    code: string,
    request: UpdateProductRequest
  ) => Promise<Product>;
  /** `pages.userSettings.products` subtree. */
  readonly dict: I18nRecord;
}

/** Create a product, or rename, describe or archive one. */
export default function ProductFormModal(props: ProductFormModalProps) {
  if (!props.show) return null;
  return <ProductForm key={props.editing?.code ?? "new"} {...props} />;
}

function ProductForm({
  editing,
  onClose,
  onCreate,
  onUpdate,
  dict: productsDict,
}: ProductFormModalProps) {
  const dict = (productsDict?.form as I18nRecord) ?? {};
  const [draft, setDraft] = useState<ProductDraft>(() => draftOf(editing));
  const [problem, setProblem] = useState<ProductDraftError | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    const result = editing ? toUpdateProduct(draft) : toCreateProduct(draft);
    setRefusal(null);
    if (!result.ok) {
      setProblem(result.error);
      return;
    }
    setProblem(null);
    setSaving(true);
    try {
      const saved = editing
        ? await onUpdate(editing.code, result.value as UpdateProductRequest)
        : await onCreate(result.value as CreateProductRequest);
      const params = { name: saved.name };
      toast.success(
        editing ? tr("saved", dict, params) : tr("created", dict, params)
      );
      onClose();
    } catch (error) {
      setRefusal(refusalText(error, tr("saveError", dict)));
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormModal
      isOpen
      onClose={onClose}
      title={
        editing
          ? tr("editTitle", dict, { name: editing.name })
          : tr("createTitle", dict)
      }
      submitLabel={editing ? tr("save", dict) : tr("create", dict)}
      cancelLabel={tr("cancel", dict)}
      showCancelButton
      isProcessing={saving}
      onSubmit={() => void submit()}
      size="lg"
    >
      <div className="flex flex-col gap-4">
        <div>
          <Label htmlFor="product-code">{tr("code", dict)}</Label>
          <TextInput
            id="product-code"
            value={draft.code}
            disabled={editing !== null || saving}
            onChange={(e) => setDraft({ ...draft, code: e.target.value })}
          />
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            {tr("codeHelp", dict)}
          </p>
        </div>
        <div>
          <Label htmlFor="product-name">{tr("name", dict)}</Label>
          <TextInput
            id="product-name"
            value={draft.name}
            disabled={saving}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
        </div>
        <div>
          <Label htmlFor="product-description">{tr("description", dict)}</Label>
          <Textarea
            id="product-description"
            rows={3}
            value={draft.description}
            disabled={saving}
            onChange={(e) =>
              setDraft({ ...draft, description: e.target.value })
            }
          />
        </div>
        {editing && (
          <div>
            <Label htmlFor="product-status">{tr("status", dict)}</Label>
            <Select
              id="product-status"
              value={draft.status}
              disabled={saving}
              onChange={(e) =>
                setDraft({ ...draft, status: e.target.value as ProductStatus })
              }
            >
              {(["ACTIVE", "ARCHIVED"] as const).map((status) => (
                <option key={status} value={status}>
                  {trDynamic(`statuses.${status}`, productsDict)}
                </option>
              ))}
            </Select>
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              {tr("archivedHelp", dict)}
            </p>
          </div>
        )}
        {problem && (
          <ErrorText>{trDynamic(`errors.${problem}`, dict)}</ErrorText>
        )}
        {refusal && <ErrorText>{refusal}</ErrorText>}
      </div>
    </FormModal>
  );
}
