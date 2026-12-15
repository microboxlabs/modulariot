"use client";

import { useState } from "react";
import { Badge, Button, Label, Spinner, TextInput } from "flowbite-react";
import { HiPlus } from "react-icons/hi";
import BaseTable, {
  type BaseTableColumn,
} from "@/features/common/components/base-table/base-table";
import ConfirmationModal from "@/features/common/components/confirmation-modal/confirmation-modal";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import { CARD, SectionTitle } from "./module-access";
import { SecretOnce } from "./secret-once";
import { createKey, revokeKey } from "./team-api";
import { formatDate } from "./team-members-tab";
import {
  expiryDays,
  keyDisplay,
  keyState,
  MAX_KEY_DAYS,
  type KeyState,
} from "./team-model";
import type { ApiKey, ServiceAccount } from "./team.types";

const STATE_COLOR: Record<KeyState, string> = {
  active: "blue",
  expired: "gray",
  revoked: "gray",
};

function keyColumns({
  lang,
  d,
  onRevoke,
}: Readonly<{
  lang: string;
  d: I18nRecord;
  onRevoke: (key: ApiKey) => void;
}>): BaseTableColumn<ApiKey>[] {
  const now = new Date();
  return [
    {
      key: "name",
      label: tr("colName", d),
      filter: "search",
      value: (apiKey) => apiKey.name || "—",
    },
    {
      key: "key",
      label: tr("colKey", d),
      filter: "search",
      value: (apiKey) => keyDisplay(apiKey.keyId),
      render: (apiKey) => (
        <span className="font-mono text-xs">{keyDisplay(apiKey.keyId)}</span>
      ),
    },
    {
      key: "last_used",
      label: tr("colLastUsed", d),
      filter: "date",
      value: (apiKey) => apiKey.lastUsedAt,
      render: (apiKey) => formatDate(apiKey.lastUsedAt, lang, tr("never", d)),
    },
    {
      key: "expires",
      label: tr("colExpires", d),
      filter: "date",
      value: (apiKey) => apiKey.expiresAt,
      render: (apiKey) =>
        formatDate(apiKey.expiresAt, lang, tr("keyDaysNever", d)),
    },
    {
      key: "status",
      label: tr("colStatus", d),
      filter: "options",
      value: (apiKey) => tr(`key_${keyState(apiKey, now)}`, d),
      render: (apiKey) => {
        const state = keyState(apiKey, now);
        return (
          <Badge color={STATE_COLOR[state]} className="w-fit whitespace-nowrap">
            {state === "revoked"
              ? tr("keyRevokedOn", d, {
                  date: formatDate(apiKey.revokedAt, lang),
                })
              : tr(`key_${state}`, d)}
          </Badge>
        );
      },
    },
    {
      key: "actions",
      label: "",
      value: () => null,
      sortable: false,
      render: (apiKey) =>
        keyState(apiKey, now) !== "revoked" && (
          <div className="flex justify-end">
            <Button
              size="xs"
              color="alternative"
              onClick={() => onRevoke(apiKey)}
            >
              {tr("revoke", d)}
            </Button>
          </div>
        ),
    },
  ];
}

interface NewKeyFormProps {
  readonly account: ServiceAccount;
  readonly d: I18nRecord;
  readonly onCreated: (secret: string) => void;
  readonly onCancel: () => void;
  readonly onError: (e: unknown) => void;
}

function NewKeyForm({
  account,
  d,
  onCreated,
  onCancel,
  onError,
}: NewKeyFormProps) {
  const [name, setName] = useState("");
  const [days, setDays] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const expiresInDays = expiryDays(days);
    if (expiresInDays === null) {
      onError(
        new Error(tr("keyDaysInvalid", d, { max: String(MAX_KEY_DAYS) }))
      );
      return;
    }
    setBusy(true);
    try {
      const created = await createKey(account.id, {
        name: name.trim(),
        expiresInDays,
      });
      onCreated(created.secret);
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 border-b border-gray-100 bg-gray-50 p-4 sm:flex-row sm:items-end dark:border-gray-700 dark:bg-gray-900/40">
      <div className="flex flex-1 flex-col gap-1">
        <Label htmlFor="key-name">{tr("colName", d)}</Label>
        <TextInput
          id="key-name"
          sizing="sm"
          placeholder={tr("keyNamePlaceholder", d)}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1 sm:w-44">
        <Label htmlFor="key-days">{tr("keyDays", d)}</Label>
        <TextInput
          id="key-days"
          type="number"
          sizing="sm"
          min={1}
          max={MAX_KEY_DAYS}
          placeholder={tr("keyDaysNever", d)}
          value={days}
          onChange={(e) => setDays(e.target.value)}
        />
      </div>
      <div className="flex gap-2">
        <Button
          color="alternative"
          size="sm"
          disabled={busy}
          onClick={onCancel}
        >
          {tr("cancel", d)}
        </Button>
        <Button color="blue" size="sm" disabled={busy} onClick={submit}>
          {busy && <Spinner size="sm" className="mr-2" />}
          {tr("create", d)}
        </Button>
      </div>
    </div>
  );
}

interface ServiceAccountKeysProps {
  readonly account: ServiceAccount;
  readonly lang: string;
  readonly d: I18nRecord;
  /** The whole dictionary, for the table's own words. */
  readonly rootDict: I18nRecord;
  readonly onChanged: () => void;
  readonly onError: (e: unknown) => void;
}

/** A service account's keys: create one (its secret is shown once here), revoke one. */
export function ServiceAccountKeys({
  account,
  lang,
  d,
  rootDict,
  onChanged,
  onError,
}: ServiceAccountKeysProps) {
  const [adding, setAdding] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<ApiKey | null>(null);
  const [busy, setBusy] = useState(false);

  const revoke = async () => {
    if (!revoking) return;
    setBusy(true);
    try {
      await revokeKey(account.id, revoking.id);
      onChanged();
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
      setRevoking(null);
    }
  };

  return (
    <section className="flex flex-col gap-4">
      <SectionTitle
        title={tr("tabKeys", d)}
        help={tr("keysSectionHelp", d)}
        action={
          !adding &&
          !secret && (
            <Button
              color="alternative"
              size="sm"
              onClick={() => setAdding(true)}
            >
              <HiPlus className="mr-1.5 h-4 w-4" />
              {tr("keyAdd", d)}
            </Button>
          )
        }
      />
      {(adding || secret) && (
        <div className={`${CARD} overflow-hidden`}>
          {adding && (
            <NewKeyForm
              account={account}
              d={d}
              onCancel={() => setAdding(false)}
              onError={onError}
              onCreated={(value) => {
                setAdding(false);
                setSecret(value);
                onChanged();
              }}
            />
          )}
          {secret && (
            <div className="flex flex-col gap-3 border-b border-gray-100 bg-gray-50 p-4 dark:border-gray-700 dark:bg-gray-900/40">
              <p className="text-sm font-medium text-gray-900 dark:text-white">
                {tr("secretTitle", d)}
              </p>
              <SecretOnce secret={secret} d={d} />
              <Button
                color="blue"
                size="sm"
                className="w-fit"
                onClick={() => setSecret(null)}
              >
                {tr("done", d)}
              </Button>
            </div>
          )}
        </div>
      )}
      <BaseTable
        label={tr("tabKeys", d)}
        columns={keyColumns({ lang, d, onRevoke: setRevoking })}
        rows={account.keys}
        rowKey={(key) => key.id}
        dictionary={rootDict}
        striped
        emptyLabel={tr("keysEmpty", d)}
      />
      <ConfirmationModal
        isOpen={revoking !== null}
        onClose={() => setRevoking(null)}
        onConfirm={revoke}
        title={tr("keyRevokeTitle", d)}
        description={tr("keyRevokeBody", d, {
          key: revoking ? keyDisplay(revoking.keyId) : "",
        })}
        confirmLabel={tr("revoke", d)}
        isProcessing={busy}
        variant="danger"
      />
    </section>
  );
}
