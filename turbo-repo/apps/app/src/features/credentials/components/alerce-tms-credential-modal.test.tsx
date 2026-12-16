import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import en from "@/lang/en.json";
import type { CredentialListItem } from "../credential.types";
import { AlerceTmsCredentialModal } from "./alerce-tms-credential-modal";

const dict = en.pages.userSettings.credentials;

const EDITING: CredentialListItem = {
  id: "demo-credential",
  name: "Alerce TMS",
  typeId: "ALERCE_TMS",
  environment: "DEVELOPMENT",
  summary: "tms-user",
  usedBy: [],
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  updatedBy: "demo-user",
  config: {
    provider: "alerce_tms",
    username: "tms-user",
    orderUsername: "diana-user",
  },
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
  render(<AlerceTmsCredentialModal {...props} />);
  return props;
}

const byId = (id: string) => document.getElementById(id) as HTMLInputElement;
const type = (id: string, value: string) =>
  fireEvent.change(byId(id), { target: { value } });
const submit = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }));

describe("AlerceTmsCredentialModal", () => {
  it("submits both users, both passwords and the seed", async () => {
    const props = setup();
    fireEvent.change(screen.getByLabelText(dict.modal.name), {
      target: { value: "Alerce TMS" },
    });
    type("alerce-tms-username", "tms-user");
    type("alerce-tms-password", "tms-pass");
    type("alerce-tms-order-username", "diana-user");
    type("alerce-tms-order-password", "diana-pass");
    type("alerce-tms-order-seed", "seed");
    submit(dict.modal.createButton);
    await waitFor(() => expect(props.onSubmit).toHaveBeenCalledTimes(1));
    expect(props.onSubmit.mock.calls[0][0]).toEqual({
      name: "Alerce TMS",
      environment: "DEVELOPMENT",
      username: "tms-user",
      password: "tms-pass",
      orderUsername: "diana-user",
      orderPassword: "diana-pass",
      orderSeed: "seed",
    });
  });

  it("masks every secret field", () => {
    setup();
    for (const id of [
      "alerce-tms-password",
      "alerce-tms-order-password",
      "alerce-tms-order-seed",
    ]) {
      expect(byId(id)).toHaveAttribute("type", "password");
    }
  });

  it("requires the enviaOrden user, password and seed on create", async () => {
    const props = setup();
    fireEvent.change(screen.getByLabelText(dict.modal.name), {
      target: { value: "Alerce TMS" },
    });
    type("alerce-tms-username", "tms-user");
    type("alerce-tms-password", "tms-pass");
    submit(dict.modal.createButton);
    expect(
      await screen.findByText(dict.validation.orderUsernameRequired)
    ).toBeInTheDocument();
    expect(
      screen.getByText(dict.validation.orderPasswordRequired)
    ).toBeInTheDocument();
    expect(
      screen.getByText(dict.validation.orderSeedRequired)
    ).toBeInTheDocument();
    expect(props.onSubmit).not.toHaveBeenCalled();
  });

  it("prefills both users and accepts blank secrets when editing", async () => {
    const props = setup(EDITING);
    await waitFor(() =>
      expect(byId("alerce-tms-order-username")).toHaveValue("diana-user")
    );
    expect(byId("alerce-tms-username")).toHaveValue("tms-user");
    expect(byId("alerce-tms-order-seed")).toHaveValue("");
    submit(dict.modal.saveButton);
    await waitFor(() => expect(props.onSubmit).toHaveBeenCalledTimes(1));
    expect(props.onSubmit.mock.calls[0][0]).toMatchObject({
      password: "",
      orderPassword: "",
      orderSeed: "",
    });
  });
});
