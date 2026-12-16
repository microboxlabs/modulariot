import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import en from "@/lang/en.json";
import type { CredentialListItem } from "../credential.types";
import { AlerceDianaTokenCredentialModal } from "./alerce-diana-token-credential-modal";

const dict = en.pages.userSettings.credentials;

const EDITING: CredentialListItem = {
  id: "demo-credential",
  name: "Alerce Diana",
  typeId: "ALERCE_DIANA_TOKEN",
  environment: "DEVELOPMENT",
  summary: "diana-user",
  usedBy: [],
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  updatedBy: "demo-user",
  config: { username: "diana-user", organization: "DEMO_ORG" },
};

function setup(editing: CredentialListItem | null = null) {
  const props = {
    show: true,
    onClose: vi.fn(),
    onSubmit: vi.fn(),
    onTest: vi.fn(),
    editing,
    dict,
  };
  render(<AlerceDianaTokenCredentialModal {...props} />);
  return props;
}

const byId = (id: string) => document.getElementById(id) as HTMLInputElement;
const type = (id: string, value: string) =>
  fireEvent.change(byId(id), { target: { value } });
const submit = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));

describe("AlerceDianaTokenCredentialModal", () => {
  it("submits user, password, organization and seed", async () => {
    const props = setup();
    fireEvent.change(screen.getByLabelText(dict.modal.name), {
      target: { value: "Alerce Diana" },
    });
    type("alerce-diana-username", "diana-user");
    type("alerce-diana-password", "diana-pass");
    type("alerce-diana-organization", "DEMO_ORG");
    type("alerce-diana-seed", "seed");
    submit(dict.modal.createButton);
    await waitFor(() => expect(props.onSubmit).toHaveBeenCalledTimes(1));
    expect(props.onSubmit.mock.calls[0][0]).toEqual({
      name: "Alerce Diana",
      environment: "DEVELOPMENT",
      username: "diana-user",
      password: "diana-pass",
      organization: "DEMO_ORG",
      seed: "seed",
    });
  });

  it("masks the password and the seed", () => {
    setup();
    expect(byId("alerce-diana-password")).toHaveAttribute("type", "password");
    expect(byId("alerce-diana-seed")).toHaveAttribute("type", "password");
  });

  it("requires the organization and the seed on create", async () => {
    const props = setup();
    fireEvent.change(screen.getByLabelText(dict.modal.name), {
      target: { value: "Alerce Diana" },
    });
    type("alerce-diana-username", "diana-user");
    type("alerce-diana-password", "diana-pass");
    submit(dict.modal.createButton);
    expect(
      await screen.findByText(dict.validation.organizationRequired)
    ).toBeInTheDocument();
    expect(screen.getByText(dict.validation.seedRequired)).toBeInTheDocument();
    expect(props.onSubmit).not.toHaveBeenCalled();
  });

  it("prefills user and organization and accepts blank secrets when editing", async () => {
    const props = setup(EDITING);
    await waitFor(() =>
      expect(byId("alerce-diana-organization")).toHaveValue("DEMO_ORG")
    );
    expect(byId("alerce-diana-username")).toHaveValue("diana-user");
    expect(byId("alerce-diana-seed")).toHaveValue("");
    submit(dict.modal.saveButton);
    await waitFor(() => expect(props.onSubmit).toHaveBeenCalledTimes(1));
    expect(props.onSubmit.mock.calls[0][0]).toMatchObject({
      password: "",
      seed: "",
    });
  });
});
