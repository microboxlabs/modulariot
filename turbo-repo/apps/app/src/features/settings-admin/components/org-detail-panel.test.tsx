import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import OrgDetailPanel from "./org-detail-panel";

vi.mock("../hooks/use-org-modules", () => ({
  useOrgModules: () => ({ modules: [], isLoading: false, error: undefined }),
}));

vi.mock("./modules-list", () => ({ default: () => null }));
vi.mock("../gps-webhooks/gps-webhook-card", () => ({
  default: () => <div data-testid="gps-webhooks" />,
}));
vi.mock("../whatsapp/whatsapp-channel-card", () => ({
  default: () => <div data-testid="whatsapp-channel" />,
}));
vi.mock("../platform/org-service-account-card", () => ({
  default: () => <div data-testid="service-account" />,
}));
vi.mock("../platform/org-product-plan-card", () => ({
  default: ({
    slug,
    parentSlug,
  }: {
    slug: string;
    parentSlug: string | null;
  }) => <div data-testid="product-plan">{parentSlug ?? slug}</div>,
}));

describe("OrgDetailPanel", () => {
  it("shows GPS webhooks to an owner; WhatsApp and email are in Comunicaciones", () => {
    render(
      <OrgDetailPanel
        organization={{
          id: 1,
          slug: "mintral",
          displayName: "Mintral",
          taxId: null,
          role: "OWNER",
          isParent: true,
        }}
        dict={{}}
        lang="es"
        isPlatformOwner={false}
      />
    );

    expect(screen.queryByTestId("whatsapp-channel")).toBeNull();
    expect(screen.getByTestId("gps-webhooks")).toBeInTheDocument();
  });

  it("hides organization settings from regular members", () => {
    render(
      <OrgDetailPanel
        organization={{
          id: 1,
          slug: "mintral",
          displayName: "Mintral",
          taxId: null,
          role: "MEMBER",
          isParent: true,
        }}
        dict={{}}
        lang="es"
        isPlatformOwner={false}
      />
    );

    expect(screen.queryByTestId("whatsapp-channel")).not.toBeInTheDocument();
    expect(screen.queryByTestId("gps-webhooks")).not.toBeInTheDocument();
  });

  it("shows the service account and plan only to a platform owner", () => {
    const organization = {
      id: 1,
      slug: "mintral",
      displayName: "Mintral",
      taxId: null,
      role: "MEMBER" as const,
      isParent: true,
    };
    const { rerender } = render(
      <OrgDetailPanel
        organization={organization}
        dict={{}}
        lang="es"
        isPlatformOwner={false}
        platformParentSlug={null}
      />
    );
    expect(screen.queryByTestId("service-account")).not.toBeInTheDocument();
    expect(screen.queryByTestId("product-plan")).not.toBeInTheDocument();

    rerender(
      <OrgDetailPanel
        organization={organization}
        dict={{}}
        lang="es"
        isPlatformOwner
        platformParentSlug={null}
      />
    );
    expect(screen.getByTestId("service-account")).toBeInTheDocument();
    expect(screen.getByTestId("product-plan")).toHaveTextContent("mintral");
  });

  it("does not treat an Alfresco site role as application ownership", () => {
    render(
      <OrgDetailPanel
        organization={{
          id: 1,
          slug: "mintral",
          displayName: "Mintral",
          taxId: null,
          role: "SITE_MANAGER",
          isParent: true,
        }}
        dict={{}}
        lang="es"
        isPlatformOwner={false}
      />
    );

    expect(screen.queryByTestId("whatsapp-channel")).not.toBeInTheDocument();
    expect(screen.queryByTestId("gps-webhooks")).not.toBeInTheDocument();
  });
});
