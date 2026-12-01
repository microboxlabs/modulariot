import { fireEvent, render, screen } from "@testing-library/react";
import { SWRConfig } from "swr";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { state } = vi.hoisted(() => ({
  state: {
    pathname: "/app/es/users/settings/organizations",
    isPlatformOwner: false,
    ownerLoading: false,
  },
}));

vi.mock("next/navigation", () => ({ usePathname: () => state.pathname }));
const { signOut } = vi.hoisted(() => ({ signOut: vi.fn() }));
vi.mock("next-auth/react", () => ({ signOut }));
vi.mock("../platform/use-platform-membership", () => ({
  useIsPlatformOwner: () => ({
    isPlatformOwner: state.isPlatformOwner,
    isLoading: state.ownerLoading,
  }),
}));

import { NoOrganizationGate } from "./no-organization-gate";

const d = {
  noAccessTitle: "No access yet",
  noAccessAsk: "Ask an admin",
  emailNotVerifiedTitle: "Confirm your email",
  emailNotVerifiedBody: "Open the link we sent",
  signInAgain: "Sign in again",
};

function renderGate() {
  return render(
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      <NoOrganizationGate d={d}>
        <p>page content</p>
      </NoOrganizationGate>
    </SWRConfig>
  );
}

beforeEach(() => {
  // The scopes route answers 403: the caller belongs to no organization.
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) =>
      url.includes("/api/user/scopes")
        ? new Response(null, { status: 403 })
        : new Response("[]", { status: 200 })
    )
  );
  state.pathname = "/app/es/users/settings/organizations";
  state.isPlatformOwner = false;
  state.ownerLoading = false;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("NoOrganizationGate without an organization", () => {
  it("lets a platform owner open Settings › Organizations", async () => {
    state.isPlatformOwner = true;

    renderGate();

    expect(await screen.findByText("page content")).toBeInTheDocument();
    expect(screen.queryByText("No access yet")).not.toBeInTheDocument();
  });

  it("keeps a user who is not a platform owner out of Settings › Organizations", async () => {
    renderGate();

    expect(await screen.findByText("No access yet")).toBeInTheDocument();
    expect(screen.queryByText("page content")).not.toBeInTheDocument();
  });

  it("keeps a platform owner out of other pages", async () => {
    state.isPlatformOwner = true;
    state.pathname = "/app/es/symptoms";

    renderGate();

    expect(await screen.findByText("No access yet")).toBeInTheDocument();
  });

  it("shows no 'no access' screen while the platform role is still loading", async () => {
    state.ownerLoading = true;

    renderGate();

    // Let the scopes 403 resolve, then check nothing was denied.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByText("No access yet")).not.toBeInTheDocument();
    expect(screen.queryByText("page content")).not.toBeInTheDocument();
  });
});

describe("NoOrganizationGate with an unconfirmed email", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url.includes("/api/user/scopes")
          ? Response.json(
              { error: "Email not verified", code: "email_not_verified" },
              { status: 403 }
            )
          : new Response("[]", { status: 200 })
      )
    );
    state.pathname = "/app/es/symptoms";
  });

  it("asks to confirm the email instead of showing the no-access screen", async () => {
    renderGate();

    expect(await screen.findByText("Confirm your email")).toBeInTheDocument();
    expect(screen.queryByText("No access yet")).not.toBeInTheDocument();
    expect(screen.queryByText("page content")).not.toBeInTheDocument();
  });

  it("signs out so the person can sign in again", async () => {
    renderGate();

    fireEvent.click(await screen.findByText("Sign in again"));

    expect(signOut).toHaveBeenCalledWith({ callbackUrl: "/app" });
  });

  it("asks a platform owner to confirm the email on Settings › Organizations too", async () => {
    state.isPlatformOwner = true;
    state.pathname = "/app/es/users/settings/organizations";

    renderGate();

    expect(await screen.findByText("Confirm your email")).toBeInTheDocument();
  });
});
