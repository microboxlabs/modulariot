export type NavBarMessages = {
  signOutLabel: string;
  search: string;
};

export type SecuredNavBarProps = {
  messages: NavBarMessages;
  isSeachEnabled?: boolean;
  /** Whether the header shows the client's logo (Coordinador) instead of the owl (ModularIoT). */
  isClientBranded: boolean;
  /** Server-fetched org logo used as fallback while client-side logos load */
  initialOrgLogo?: string | null;
  initialOrgLogoDark?: string | null;
  /** Threaded down to SpotlightSearch so its results stay in sync with the sidebar's Harness settings gate. */
  isHarnessSettingsEnabled?: boolean;
  /** Threaded down to SpotlightSearch so it hides the dashboard workspace when the sidebar does. */
  isDashboardServerEnabled?: boolean;
};
