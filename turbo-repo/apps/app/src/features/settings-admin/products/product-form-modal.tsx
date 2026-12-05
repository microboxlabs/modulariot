"use client";

import { useState } from "react";
import { Textarea, TextInput } from "flowbite-react";
import { toast } from "sonner";
import FormModal from "@/features/common/components/form-modal/form-modal";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import {
  toCreateProduct,
  type ProductDraft,
  type ProductDraftError,
} from "./products-form";
import { refusalText } from "./products-api";
import type { CreateProductRequest, Product } from "./products.types";
import { ErrorText, Field } from "./products-ui";

const EMPTY: ProductDraft = { code: "", name: "", description: "" };

interface ProductFormModalProps {
  readonly show: boolean;
  readonly onClose: () => void;
  readonly onCreate: (request: CreateProductRequest) => Promise<Product>;
  /** `pages.userSettings.products` subtree. */
  readonly dict: I18nRecord;
}

/** Create a product. A product's name, description and status are edited where they are shown. */
export default function ProductFormModal(props: ProductFormModalProps) {
  if (!props.show) return null;
  return <ProductForm {...props} />;
}

function ProductForm({
  onClose,
  onCreate,
  dict: productsDict,
}: ProductFormModalProps) {
  const dict = (productsDict?.form as I18nRecord) ?? {};
  const [draft, setDraft] = useState<ProductDraft>(EMPTY);
  const [problem, setProblem] = useState<ProductDraftError | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const errorFor = (field: ProductDraftError) =>
    problem === field ? trDynamic(`errors.${field}`, dict) : null;

  const submit = async () => {
    const result = toCreateProduct(draft);
    setRefusal(null);
    if (!result.ok) {
      setProblem(result.error);
      return;
    }
    setProblem(null);
    setSaving(true);
    try {
      const saved = await onCreate(result.value);
      toast.success(tr("created", dict, { name: saved.name }));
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
      title={tr("createTitle", dict)}
      submitLabel={tr("create", dict)}
      cancelLabel={tr("cancel", dict)}
      showCancelButton
      isProcessing={saving}
      onSubmit={() => void submit()}
      size="lg"
    >
      <div className="flex flex-col gap-4">
        <Field
          id="product-name"
          label={tr("name", dict)}
          error={errorFor("name")}
        >
          <TextInput
            id="product-name"
            value={draft.name}
            maxLength={80}
            disabled={saving}
            color={problem === "name" ? "failure" : undefined}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
        </Field>
        <Field
          id="product-code"
          label={tr("code", dict)}
          help={tr("codeHelp", dict)}
          error={errorFor("code")}
        >
          <TextInput
            id="product-code"
            value={draft.code}
            maxLength={32}
            disabled={saving}
            color={problem === "code" ? "failure" : undefined}
            className="font-mono"
            onChange={(e) =>
              setDraft({ ...draft, code: e.target.value.toLowerCase() })
            }
          />
        </Field>
        <Field
          id="product-description"
          label={tr("description", dict)}
          error={errorFor("description")}
        >
          <Textarea
            id="product-description"
            rows={3}
            maxLength={500}
            value={draft.description}
            disabled={saving}
            onChange={(e) =>
              setDraft({ ...draft, description: e.target.value })
            }
          />
        </Field>
        {refusal && <ErrorText>{refusal}</ErrorText>}
      </div>
    </FormModal>
  );
}
