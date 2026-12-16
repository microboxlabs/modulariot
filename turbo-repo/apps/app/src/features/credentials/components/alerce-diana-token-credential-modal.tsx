"use client";

import { TextInput } from "flowbite-react";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import { SettingsFormField } from "@/features/settings-admin/components/settings-form-field";
import {
  AlerceDianaTokenCredentialEditSchema,
  AlerceDianaTokenCredentialSchema,
  type AlerceDianaTokenConfig,
  type AlerceDianaTokenFormData,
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
  typeId: "ALERCE_DIANA_TOKEN",
  idPrefix: "alerce-diana",
  addTitleKey: "modal.alerceDianaTokenAddTitle",
  editTitleKey: "modal.alerceDianaTokenEditTitle",
  subtitleKey: "modal.alerceDianaTokenSubtitle",
  logoAltKey: "types.alerceDianaToken.name",
};

const DEFAULTS: AlerceDianaTokenFormData = {
  name: "",
  environment: "DEVELOPMENT",
  username: "",
  password: "",
  organization: "",
  seed: "",
};

function toFormValues(editing: CredentialListItem): AlerceDianaTokenFormData {
  const config = editing.config as AlerceDianaTokenConfig;
  return {
    name: editing.name,
    environment: editing.environment,
    username: config.username ?? "",
    password: "",
    organization: config.organization ?? "",
    seed: "",
  };
}

/** Create/edit form for an Alerce Diana Token credential. Password and seed are write-only. */
export function AlerceDianaTokenCredentialModal(
  props: CredentialModalProps<AlerceDianaTokenFormData>
) {
  const { dict } = props;
  const state = useCredentialForm<AlerceDianaTokenFormData>({
    ...props,
    defaults: DEFAULTS,
    schema: AlerceDianaTokenCredentialSchema,
    editSchema: AlerceDianaTokenCredentialEditSchema,
    toFormValues,
  });

  const {
    register,
    formState: { errors },
  } = state.form;

  return (
    <CredentialFormShell {...props} chrome={CHROME} state={state}>
      <SettingsFormField
        id="alerce-diana-username"
        label={tr("modal.username", dict)}
        error={trDynamic(errors.username?.message ?? "", dict)}
      >
        <TextInput
          id="alerce-diana-username"
          autoComplete="off"
          spellCheck={false}
          placeholder={tr("modal.usernamePlaceholder", dict)}
          {...register("username")}
          color={errors.username ? "failure" : undefined}
        />
      </SettingsFormField>
      <SettingsFormField
        id="alerce-diana-password"
        label={tr("modal.password", dict)}
        error={trDynamic(errors.password?.message ?? "", dict)}
      >
        <TextInput
          id="alerce-diana-password"
          type="password"
          autoComplete="new-password"
          spellCheck={false}
          placeholder={
            state.isEdit
              ? tr("modal.passwordEditPlaceholder", dict)
              : tr("modal.passwordPlaceholder", dict)
          }
          {...register("password")}
          color={errors.password ? "failure" : undefined}
        />
      </SettingsFormField>
      <SettingsFormField
        id="alerce-diana-organization"
        label={tr("modal.organization", dict)}
        error={trDynamic(errors.organization?.message ?? "", dict)}
      >
        <TextInput
          id="alerce-diana-organization"
          autoComplete="off"
          spellCheck={false}
          placeholder={tr("modal.organizationPlaceholder", dict)}
          {...register("organization")}
          color={errors.organization ? "failure" : undefined}
        />
      </SettingsFormField>
      <SettingsFormField
        id="alerce-diana-seed"
        label={tr("modal.seed", dict)}
        error={trDynamic(errors.seed?.message ?? "", dict)}
      >
        <TextInput
          id="alerce-diana-seed"
          type="password"
          autoComplete="new-password"
          spellCheck={false}
          placeholder={
            state.isEdit
              ? tr("modal.seedEditPlaceholder", dict)
              : tr("modal.seedPlaceholder", dict)
          }
          {...register("seed")}
          color={errors.seed ? "failure" : undefined}
        />
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
          {tr("modal.seedHelp", dict)}
        </p>
      </SettingsFormField>
    </CredentialFormShell>
  );
}
