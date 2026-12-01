import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next-auth/react", () => ({ signOut: vi.fn() }));

import { AcceptInvitation } from "./accept-invitation";

const d = {
  acceptTitle: "Accept the invitation",
  acceptOtherEmail: "Sign in with the invited email",
  emailNotVerifiedTitle: "Confirm your email",
  emailNotVerifiedBody: "Open the link we sent",
  signInAgain: "Sign in again",
};

function refuse(body: object) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(body, { status: 403 }))
  );
}

describe("AcceptInvitation", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("asks to confirm the email when the modulith answers email_not_verified", async () => {
    refuse({ error: "Email not verified", code: "email_not_verified" });

    render(<AcceptInvitation token="t" lang="es" d={d} />);

    expect(await screen.findByText("Confirm your email")).toBeInTheDocument();
    expect(
      screen.queryByText("Sign in with the invited email")
    ).not.toBeInTheDocument();
  });

  it("asks for the invited email on any other 403", async () => {
    refuse({ error: "Invitation is for another email" });

    render(<AcceptInvitation token="t" lang="es" d={d} />);

    expect(
      await screen.findByText("Sign in with the invited email")
    ).toBeInTheDocument();
  });
});
