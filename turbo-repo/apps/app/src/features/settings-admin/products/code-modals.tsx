"use client";

import { useMemo, useState } from "react";
import { Button, Label, Radio, TextInput } from "flowbite-react";
import { digitsOnly } from "./products-form";
import { toast } from "sonner";
import FormModal from "@/features/common/components/form-modal/form-modal";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import OrgSearchPicker from "../platform/org-search-picker";
import { usePlatformOrganizations } from "../platform/use-platform-organizations";
import { switcherOrgs } from "../platform/usage-tenants-view";
import { refusalText } from "./products-api";
import {
  EMPTY_BATCH_DRAFT,
  EMPTY_CODE_DRAFT,
  toBatch,
  toCreateCode,
  type BatchDraft,
  type BatchDraftError,
  type CodeDraft,
  type CodeDraftError,
} from "./products-form";
import type {
  BatchRequest,
  BatchResult,
  CreateCodeRequest,
  PromotionCode,
} from "./products.types";
import { ErrorText, Field, todayUtc } from "./products-ui";

/** Top-level organizations, the ones a code or a plan can name. */
export function useTopLevelOrgs() {
  const { organizations } = usePlatformOrganizations(true);
  return useMemo(
    () => switcherOrgs(organizations.filter((org) => org.parentSlug === null)),
    [organizations]
  );
}

const RESTRICTIONS = ["none", "organization", "email"] as const;

interface CodeFormModalProps {
  readonly coupon: number | null;
  readonly onClose: () => void;
  readonly onCreate: (request: CreateCodeRequest) => Promise<PromotionCode>;
  /** `products.codes` subtree. */
  readonly dict: I18nRecord;
}

/** A typed or generated code, optionally for one organization or e-mail. */
export function CodeFormModal(props: CodeFormModalProps) {
  if (props.coupon === null) return null;
  return <CodeForm {...props} coupon={props.coupon} />;
}

function CodeForm({
  coupon,
  onClose,
  onCreate,
  dict: codesDict,
}: CodeFormModalProps & { coupon: number }) {
  const dict = (codesDict?.form as I18nRecord) ?? {};
  const orgs = useTopLevelOrgs();
  const [draft, setDraft] = useState<CodeDraft>(EMPTY_CODE_DRAFT);
  const [problem, setProblem] = useState<CodeDraftError | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setRefusal(null);
    const result = toCreateCode(coupon, draft, todayUtc());
    if (!result.ok) {
      setProblem(result.error);
      return;
    }
    setProblem(null);
    setSaving(true);
    try {
      const created = await onCreate(result.value);
      toast.success(tr("created", dict, { code: created.code }));
      onClose();
    } catch (error) {
      setRefusal(refusalText(error, tr("saveError", dict)));
    } finally {
      setSaving(false);
    }
  };

  return (
    <FormModal
      aboveDrawer
      isOpen
      onClose={onClose}
      title={tr("title", dict)}
      submitLabel={tr("create", dict)}
      cancelLabel={tr("cancel", dict)}
      showCancelButton
      isProcessing={saving}
      onSubmit={() => void submit()}
      size="2xl"
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
          <Field
            id="code-text"
            label={tr("code", dict)}
            help={tr("codeHelp", dict)}
            error={problem === "code" ? tr("errors.code", dict) : null}
          >
            <TextInput
              id="code-text"
              value={draft.code}
              maxLength={40}
              disabled={saving}
              className="font-mono"
              onChange={(e) =>
                setDraft({ ...draft, code: e.target.value.toUpperCase() })
              }
            />
          </Field>
          <Field
            id="code-max"
            label={tr("maxRedemptions", dict)}
            help={tr("maxRedemptionsHelp", dict)}
            error={
              problem === "maxRedemptions"
                ? tr("errors.maxRedemptions", dict)
                : null
            }
          >
            <TextInput
              id="code-max"
              inputMode="numeric"
              value={draft.maxRedemptions}
              disabled={saving}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  maxRedemptions: digitsOnly(e.target.value),
                })
              }
            />
          </Field>
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium text-gray-900 dark:text-white">
            {tr("restriction", dict)}
          </legend>
          <div className="flex flex-wrap gap-4">
            {RESTRICTIONS.map((restriction) => (
              <label
                key={restriction}
                className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300"
              >
                <Radio
                  name="code-restriction"
                  value={restriction}
                  checked={draft.restriction === restriction}
                  disabled={saving}
                  onChange={() => setDraft({ ...draft, restriction })}
                />
                {trDynamic(`restrictions.${restriction}`, dict)}
              </label>
            ))}
          </div>
        </fieldset>
        {draft.restriction === "organization" && (
          <div>
            <Label htmlFor="code-org">{tr("organization", dict)}</Label>
            <OrgSearchPicker
              id="code-org"
              orgs={orgs}
              value={draft.organization}
              onChange={(organization) => setDraft({ ...draft, organization })}
              placeholder={tr("chooseOrganization", dict)}
              noMatches={tr("noMatches", dict)}
              refine={(hidden) => tr("refine", dict, { count: String(hidden) })}
            />
          </div>
        )}
        {draft.restriction === "email" && (
          <div>
            <Label htmlFor="code-email">{tr("email", dict)}</Label>
            <TextInput
              id="code-email"
              type="email"
              value={draft.email}
              disabled={saving}
              onChange={(e) => setDraft({ ...draft, email: e.target.value })}
            />
          </div>
        )}
        <Field
          id="code-expires"
          label={tr("expiresAt", dict)}
          help={tr("expiresAtHelp", dict)}
          className="sm:w-1/2 sm:pr-2"
        >
          <TextInput
            id="code-expires"
            type="date"
            value={draft.expiresAt}
            disabled={saving}
            onChange={(e) => setDraft({ ...draft, expiresAt: e.target.value })}
          />
        </Field>
        {problem && problem !== "code" && problem !== "maxRedemptions" && (
          <ErrorText>{trDynamic(`errors.${problem}`, dict)}</ErrorText>
        )}
        {refusal && <ErrorText>{refusal}</ErrorText>}
      </div>
    </FormModal>
  );
}

interface BatchModalProps {
  readonly coupon: number | null;
  readonly onClose: () => void;
  readonly onGenerate: (request: BatchRequest) => Promise<BatchResult>;
  /** `products.codes` subtree. */
  readonly dict: I18nRecord;
}

/** Generate N single-use codes, then show them for copying. */
export function BatchModal(props: BatchModalProps) {
  if (props.coupon === null) return null;
  return <BatchForm {...props} coupon={props.coupon} />;
}

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function BatchForm({
  coupon,
  onClose,
  onGenerate,
  dict: codesDict,
}: BatchModalProps & { coupon: number }) {
  const dict = (codesDict?.batch as I18nRecord) ?? {};
  const [draft, setDraft] = useState<BatchDraft>(EMPTY_BATCH_DRAFT);
  const [problem, setProblem] = useState<BatchDraftError | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<readonly string[] | null>(null);

  const submit = async () => {
    if (result) {
      onClose();
      return;
    }
    setRefusal(null);
    const request = toBatch(coupon, draft, todayUtc());
    if (!request.ok) {
      setProblem(request.error);
      return;
    }
    setProblem(null);
    setSaving(true);
    try {
      const generated = await onGenerate(request.value);
      const codes = generated.codes.map((code) => code.code);
      toast.success(tr("generated", dict, { count: String(codes.length) }));
      setResult(codes);
    } catch (error) {
      setRefusal(refusalText(error, tr("saveError", dict)));
    } finally {
      setSaving(false);
    }
  };

  const copyAll = async () => {
    if (result && (await copy(result.join("\n")))) {
      toast.success(tr("copiedAll", dict, { count: String(result.length) }));
    }
  };

  return (
    <FormModal
      aboveDrawer
      isOpen
      onClose={() => {
        if (!saving) onClose();
      }}
      title={result ? tr("resultTitle", dict) : tr("title", dict)}
      subtitle={result ? undefined : tr("help", dict)}
      submitLabel={result ? tr("done", dict) : tr("generate", dict)}
      cancelLabel={tr("cancel", dict)}
      showCancelButton={!result}
      isProcessing={saving}
      onSubmit={() => void submit()}
      size="xl"
    >
      {result ? (
        <div className="flex flex-col gap-3">
          <textarea
            readOnly
            aria-label={tr("resultTitle", dict)}
            className="h-64 w-full rounded-lg border border-gray-300 bg-gray-50 p-2 font-mono text-xs dark:border-gray-600 dark:bg-gray-700 dark:text-white"
            value={result.join("\n")}
          />
          <div>
            <Button size="xs" color="light" onClick={() => void copyAll()}>
              {tr("copyAll", dict)}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
            <Field
              id="batch-count"
              label={tr("count", dict)}
              help={tr("countHelp", dict)}
            >
              <TextInput
                id="batch-count"
                type="number"
                min={1}
                max={500}
                step={1}
                inputMode="numeric"
                value={draft.count}
                disabled={saving}
                onChange={(e) =>
                  setDraft({ ...draft, count: digitsOnly(e.target.value) })
                }
              />
            </Field>
            <Field
              id="batch-prefix"
              label={tr("prefix", dict)}
              help={tr("prefixHelp", dict)}
            >
              <TextInput
                id="batch-prefix"
                value={draft.prefix}
                maxLength={20}
                disabled={saving}
                className="font-mono"
                onChange={(e) =>
                  setDraft({ ...draft, prefix: e.target.value.toUpperCase() })
                }
              />
            </Field>
            <Field
              id="batch-expires"
              label={tr("expiresAt", dict)}
              help={tr("expiresAtHelp", dict)}
            >
              <TextInput
                id="batch-expires"
                type="date"
                value={draft.expiresAt}
                disabled={saving}
                onChange={(e) =>
                  setDraft({ ...draft, expiresAt: e.target.value })
                }
              />
            </Field>
          </div>
          {problem && (
            <ErrorText>{trDynamic(`errors.${problem}`, dict)}</ErrorText>
          )}
          {refusal && <ErrorText>{refusal}</ErrorText>}
        </div>
      )}
    </FormModal>
  );
}

export { copy as copyToClipboard };
