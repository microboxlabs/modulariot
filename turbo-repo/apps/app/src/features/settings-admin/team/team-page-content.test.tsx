import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import en from "@/lang/en.json";
import es from "@/lang/es.json";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import type {
  CatalogPermission,
  CatalogRole,
  Invitation,
  ServiceAccount,
  Team,
  TeamMember,
} from "./team.types";

const data = vi.hoisted(() => {
  const member = (
    over: Partial<TeamMember> & { userId: string }
  ): TeamMember => ({
    email: `${over.userId}@example.test`,
    name: null,
    baseRole: "MEMBER",
    status: "ACTIVE",
    source: "NATIVE",
    roles: [],
    joinedAt: "2026-01-01T00:00:00Z",
    lastSeenAt: null,
    ...over,
  });
  const members: TeamMember[] = [
    member({ userId: "u1", name: "Member Alpha", baseRole: "OWNER" }),
    member({
      userId: "u2",
      name: "Member Beta",
      baseRole: "ADMIN",
      roles: ["TOWER_OPERATOR"],
    }),
    member({
      userId: "u3",
      name: "Member Gamma",
      roles: ["TOWER_OPERATOR"],
      status: "SUSPENDED",
    }),
  ];
  const roles: CatalogRole[] = [
    {
      key: "TOWER_OPERATOR",
      module: "tower",
      label: { en: "Tower operator" },
      permissions: [],
    },
  ];
  const teams: Team[] = [
    {
      id: "t1",
      name: "Night shift",
      description: null,
      source: "NATIVE",
      members: ["u1", "u3"],
      roles: [],
      createdAt: "2026-01-01T00:00:00Z",
    },
  ];
  teams.push({ ...teams[0], id: "t2", name: "Day shift", members: [] });
  const permissions: CatalogPermission[] = [
    {
      key: "tower:read",
      module: "tower",
      label: { en: "Read tower", es: "Leer torre" },
      explicitOnly: false,
      ownerOnly: false,
    },
    {
      key: "trips:read",
      module: "trips",
      label: { en: "Read trips", es: "Leer viajes" },
      explicitOnly: false,
      ownerOnly: false,
    },
  ];
  const invitations: Invitation[] = ["alpha", "beta"].map((id) => ({
    id,
    email: `${id}@example.test`,
    baseRole: "MEMBER",
    roles: [],
    invitedBy: "inviter@example.test",
    createdAt: "2026-01-01T00:00:00Z",
    expiresAt: "2026-01-08T00:00:00Z",
    expired: true,
    organization: "example-organization",
  }));
  const accounts: ServiceAccount[] = ["alpha", "beta"].map((id) => ({
    id,
    name: `Account ${id}`,
    description: null,
    disabled: false,
    roles: [],
    keys: [],
    createdAt: "2026-01-01T00:00:00Z",
    createdBy: null,
    tokenCredentialRef: null,
  }));
  return {
    members,
    roles,
    teams,
    permissions,
    invitations,
    accounts,
    canManageKeys: true,
    catalogError: null as Error | null,
    accessError: null as Error | null,
  };
});

vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: { user: { email: "u1@example.test" } } }),
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  useParams: () => ({ lang: "en" }),
  usePathname: () => "/en/users/settings/team",
}));
vi.mock("@/features/common/components/Breadcrumb/Breadcrumb", () => ({
  Breadcrumb: () => null,
}));
vi.mock("./team-api", () => ({
  useTeamAccess: () => ({
    accessError: data.accessError,
    accessLoading: false,
    can: (permission: string) =>
      !data.accessError &&
      (permission !== "apikeys:manage" || data.canManageKeys),
  }),
  useTeam: () => ({
    data: { organization: "example-organization", members: data.members },
    mutate: vi.fn(),
  }),
  useInvitations: () => ({ data: data.invitations, mutate: vi.fn() }),
  useTeams: () => ({ data: data.teams, mutate: vi.fn() }),
  useServiceAccounts: () => ({ data: data.accounts, mutate: vi.fn() }),
  useCustomRoles: () => ({ data: [] }),
  useCustomRoleManagement: () => ({ data: { canManage: true } }),
  useAccessCatalog: () => ({
    data: data.catalogError
      ? undefined
      : { baseRoles: [], permissions: data.permissions, roles: data.roles },
    moduleCatalog: {
      baseRoles: [],
      permissions: data.permissions,
      roles: data.roles,
    },
    error: data.catalogError,
  }),
  removeMember: vi.fn(),
  resendInvitation: vi.fn(),
  revokeInvitation: vi.fn(),
  setBaseRole: vi.fn(),
  deleteTeam: vi.fn(),
}));

import { hasMemberBar } from "./team-toolbar";
import { NO_MEMBER_FILTERS } from "./team-filters";
import TeamPageContent from "./team-page-content";

function renderPage(lang = "en") {
  const dictionary = lang === "es" ? es : en;
  render(
    <TeamPageContent
      dict={dictionary.pages.userSettings as unknown as I18nRecord}
      rootDict={dictionary as unknown as I18nRecord}
      lang={lang}
    />
  );
}

function shownNames() {
  const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
  // The first cell has the name over the email; the name is the bold line.
  return rows.map(
    (row) =>
      within(row).getAllByRole("cell")[0].querySelector(".font-medium")
        ?.textContent
  );
}

/** Opens a filter badge and picks one option, as a user would. */
async function pick(badge: string, option: string) {
  await userEvent.click(screen.getByRole("button", { name: badge }));
  fireEvent.mouseDown(screen.getByRole("button", { name: option }));
  await userEvent.click(screen.getByRole("heading", { name: "Team" }));
}

beforeEach(() => {
  data.members[1].source = "NATIVE";
  data.canManageKeys = true;
  data.catalogError = null;
  data.accessError = null;
});

/** The member column's search: it finds a name or an email. */
const memberSearch = () =>
  screen.getByRole("searchbox", { name: "Search by member" });

/** A section of the side menu: its button reads its name, then what it holds. */
const section = (name: string) =>
  screen.getByRole("button", { name: new RegExp(`^${name}`) });

describe("TeamPageContent members filters", () => {
  it("reports a root-access failure and hides management actions", () => {
    data.accessError = new Error("root access unavailable");
    renderPage();
    expect(
      screen.getByText(en.pages.userSettings.team.loadFailed)
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: en.pages.userSettings.team.invite })
    ).not.toBeInTheDocument();
  });

  it("keeps the read-only module matrix and reports a custom-role loading failure", async () => {
    data.catalogError = new Error("custom roles unavailable");
    renderPage();
    await userEvent.click(section("Roles"));
    expect(
      screen.getByText(en.pages.userSettings.team.loadFailed)
    ).toBeInTheDocument();
    expect(screen.getByText("Read tower")).toBeInTheDocument();
    expect(screen.getByText("Read trips")).toBeInTheDocument();
  });

  it("lists every member", () => {
    renderPage();
    expect(shownNames()).toEqual([
      "Member Alpha",
      "Member Beta",
      "Member Gamma",
    ]);
    expect(screen.getByText("You")).toBeInTheDocument();
    expect(screen.queryByText("3 of 3")).toBeNull();
  });

  it("searches by name or email from the column's header", async () => {
    renderPage();
    await userEvent.type(memberSearch(), "beta");
    expect(shownNames()).toEqual(["Member Beta"]);
    await userEvent.clear(memberSearch());
    await userEvent.type(memberSearch(), "u2@");
    expect(shownNames()).toEqual(["Member Beta"]);
  });

  it("keeps exact module role selection in the bar", () => {
    renderPage();
    for (const name of ["Search by name or email"]) {
      expect(screen.queryByRole("searchbox", { name })).toBeNull();
    }
    expect(screen.queryByRole("button", { name: "Base role" })).toBeNull();
    expect(
      screen.getByRole("button", { name: "Module role" })
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Team" })).toBeInTheDocument();
  });

  it("filters by the selected module role", async () => {
    renderPage();
    await pick("Module role", "Tower operator");
    expect(shownNames()).toEqual(["Member Beta", "Member Gamma"]);
  });

  it("filters by team from the bar, then clears", async () => {
    renderPage();
    await pick("Team", "Night shift");
    expect(shownNames()).toEqual(["Member Alpha", "Member Gamma"]);
    await userEvent.click(
      screen.getByRole("button", { name: "Clear filters" })
    );
    expect(shownNames()).toHaveLength(3);
  });

  it("filters by status from the values the members have", async () => {
    renderPage();
    await pick("Status", "Suspended");
    expect(shownNames()).toEqual(["Member Gamma"]);
  });

  it("says nothing matches, keeping the table's columns", async () => {
    renderPage();
    await userEvent.type(memberSearch(), "nobody");
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getByText("No row matches the filters")).toBeInTheDocument();
  });

  it("hides a filter with a single option", () => {
    renderPage();
    // Every member is NATIVE, so there is nothing to pick by source.
    expect(
      screen.queryByRole("button", { name: "Source" })
    ).not.toBeInTheDocument();
  });

  it("keeps the bar's filters when switching tabs", async () => {
    renderPage();
    await pick("Team", "Night shift");
    await userEvent.click(section("Teams"));
    await userEvent.click(section("Members"));
    expect(shownNames()).toEqual(["Member Alpha", "Member Gamma"]);
  });
});

describe("TeamPageContent members bar", () => {
  it("keeps Clear filters available after the last team disappears", () => {
    const options = {
      baseRoles: [],
      roles: [],
      statuses: [],
      sources: [],
      teams: [],
    };
    expect(hasMemberBar(options, NO_MEMBER_FILTERS)).toBe(false);
    expect(hasMemberBar(options, { ...NO_MEMBER_FILTERS, teams: ["t1"] })).toBe(
      true
    );
  });
});

describe("TeamPageContent other tab searches", () => {
  it.each([
    ["Invitations", "alpha@example.test", "beta@example.test"],
    ["Teams", "Night shift", "Day shift"],
    ["API keys", "Account alpha", "Account beta"],
  ])(
    "searches the %s tab from its headers alone",
    async (tab, match, other) => {
      renderPage();
      await userEvent.click(section(tab));
      const boxes = screen.queryAllByRole("searchbox");
      expect(screen.getByText(other)).toBeInTheDocument();
      await userEvent.type(boxes[0], match);
      expect(screen.getByText(match)).toBeInTheDocument();
      expect(screen.queryByText(other)).toBeNull();
      await userEvent.type(boxes[0], "xyz");
      expect(
        screen.getByText("No row matches the filters")
      ).toBeInTheDocument();
      expect(boxes.some((box) => box.id.startsWith("team-"))).toBe(false);
    }
  );

  it("searches the Roles tab's permissions from the bar", async () => {
    renderPage();
    await userEvent.click(section("Roles"));
    const box = screen
      .getAllByRole("searchbox")
      .find((element) => element.id === "team-permission-search");
    if (!box) throw new Error("No permission search");
    await userEvent.type(box, "tower");
    expect(screen.getByText("Read tower")).toBeInTheDocument();
    expect(screen.queryByText("Read trips")).not.toBeInTheDocument();
    expect(screen.getByText("1 of 2")).toBeInTheDocument();
  });

  it("hides API keys without its permission", () => {
    data.canManageKeys = false;
    renderPage();
    expect(
      screen.queryByRole("button", { name: "API keys" })
    ).not.toBeInTheDocument();
  });
});
