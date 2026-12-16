"use client";

import { TextInput } from "flowbite-react";
import type { FieldErrors, UseFormRegister } from "react-hook-form";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import { SettingsFormField } from "@/features/settings-admin/components/settings-form-field";
import {
  AlerceTmsCredentialEditSchema,
  AlerceTmsCredentialSchema,
  type AlerceTmsConfig,
  type AlerceTmsFormData,
  type CredentialListItem,
} from "../credential.types";
import {
  useCredentialForm,
  type CredentialModalProps,
} from "../use-credential-form";
import {
  CredentialFormShell,
  type CredentialFormChrome,
} from "./credential-form-shell";

const CHROME: CredentialFormChrome = {
  typeId: "ALERCE_TMS",
  idPrefix: "alerce-tms",
  addTitleKey: "modal.alerceTmsAddTitle",
  editTitleKey: "modal.alerceTmsEditTitle",
  subtitleKey: "modal.alerceTmsSubtitle",
  logoAltKey: "types.alerceTms.name",
};

const DEFAULTS: AlerceTmsFormData = {
  name: "",
  environment: "DEVELOPMENT",
  username: "",
  password: "",
  orderUsername: "",
  orderPassword: "",
  orderSeed: "",
};

function toFormValues(editing: CredentialListItem): AlerceTmsFormData {
  const config = editing.config as AlerceTmsConfig;
  return {
    name: editing.name,
    environment: editing.environment,
    username: config.username ?? "",
    password: "",
    orderUsername: config.orderUsername ?? "",
    orderPassword: "",
    orderSeed: "",
  };
}

type SecretField = "password" | "orderPassword" | "orderSeed";

interface SecretInputProps {
  readonly id: string;
  readonly field: SecretField;
  readonly label: string;
  readonly placeholder: string;
  readonly register: UseFormRegister<AlerceTmsFormData>;
  readonly errors: FieldErrors<AlerceTmsFormData>;
  readonly dict: I18nRecord;
}

function SecretInput({
  id,
  field,
  label,
  placeholder,
  register,
  errors,
  dict,
}: SecretInputProps) {
  const error = errors[field]?.message;
  return (
    <SettingsFormField
      id={id}
      label={label}
      error={trDynamic(error ?? "", dict)}
    >
      <TextInput
        id={id}
        type="password"
        autoComplete="new-password"
        spellCheck={false}
        placeholder={placeholder}
        {...register(field)}
        color={error ? "failure" : undefined}
      />
    </SettingsFormField>
  );
}

function SectionTitle({ children }: { readonly children: string }) {
  return (
    <p className="text-sm font-semibold text-gray-900 dark:text-white">
      {children}
    </p>
  );
}

/**
 * Create/edit form for Alerce: the TMS login, the Diana enviaOrden user and the
 * enviaOrden token seed. Every secret is write-only and kept when left blank.
 */
export function AlerceTmsCredentialModal(
  props: CredentialModalProps<AlerceTmsFormData>
) {
  const { dict } = props;
  const state = useCredentialForm<AlerceTmsFormData>({
    ...props,
    defaults: DEFAULTS,
    schema: AlerceTmsCredentialSchema,
    editSchema: AlerceTmsCredentialEditSchema,
    toFormValues,
  });

  const {
    register,
    formState: { errors },
  } = state.form;
  const secretProps = { register, errors, dict };
  const passwordPlaceholder = state.isEdit
    ? tr("modal.passwordEditPlaceholder", dict)
    : tr("modal.passwordPlaceholder", dict);

  return (
    <CredentialFormShell {...props} chrome={CHROME} state={state}>
      <SectionTitle>{tr("modal.alerceTmsLoginSection", dict)}</SectionTitle>
      <SettingsFormField
        id="alerce-tms-username"
        label={tr("modal.username", dict)}
        error={trDynamic(errors.username?.message ?? "", dict)}
      >
        <TextInput
          id="alerce-tms-username"
          autoComplete="off"
          spellCheck={false}
          placeholder={tr("modal.usernamePlaceholder", dict)}
          {...register("username")}
          color={errors.username ? "failure" : undefined}
        />
      </SettingsFormField>
      <SecretInput
        id="alerce-tms-password"
        field="password"
        label={tr("modal.password", dict)}
        placeholder={passwordPlaceholder}
        {...secretProps}
      />

      <SectionTitle>{tr("modal.alerceTmsOrderSection", dict)}</SectionTitle>
      <SettingsFormField
        id="alerce-tms-order-username"
        label={tr("modal.username", dict)}
        error={trDynamic(errors.orderUsername?.message ?? "", dict)}
      >
        <TextInput
          id="alerce-tms-order-username"
          autoComplete="off"
          spellCheck={false}
          placeholder={tr("modal.usernamePlaceholder", dict)}
          {...register("orderUsername")}
          color={errors.orderUsername ? "failure" : undefined}
        />
      </SettingsFormField>
      <SecretInput
        id="alerce-tms-order-password"
        field="orderPassword"
        label={tr("modal.password", dict)}
        placeholder={passwordPlaceholder}
        {...secretProps}
      />
      <SecretInput
        id="alerce-tms-order-seed"
        field="orderSeed"
        label={tr("modal.orderSeed", dict)}
        placeholder={
          state.isEdit
            ? tr("modal.orderSeedEditPlaceholder", dict)
            : tr("modal.orderSeedPlaceholder", dict)
        }
        {...secretProps}
      />
      <p className="text-xs text-gray-500 dark:text-gray-400">
        {tr("modal.passwordHelp", dict)}
      </p>
    </CredentialFormShell>
  );
}
