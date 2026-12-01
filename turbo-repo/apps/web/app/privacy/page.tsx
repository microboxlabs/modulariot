import { LegalPageLayout } from "../../components/legal/LegalPageLayout";

export const metadata = {
  title: "Privacy Policy - ModularIoT",
  description:
    "Privacy Policy for ModularIoT - Learn how we collect, use, and protect your data.",
};

export default function PrivacyPolicy() {
  return (
    <LegalPageLayout
      title="ModularIoT Privacy Policy"
      lastUpdated="December 1, 2026"
      activeLink="privacy"
    >
      <section className="mb-10">
        <h2 className="text-accent mb-4 text-2xl font-semibold">
          1. Introduction
        </h2>
        <p className="text-ink-2 leading-relaxed">
          Welcome to ModularIoT, operated by MicroboxLabs (&quot;we,&quot;
          &quot;us,&quot; or &quot;our&quot;). We are committed to protecting
          your privacy and ensuring the security of your personal information.
          This Privacy Policy explains how we collect, use, disclose, and
          safeguard your information when you use our open-source IoT monitoring
          platform and related services.
        </p>
      </section>

      <section className="mb-10">
        <h2 className="text-accent mb-4 text-2xl font-semibold">
          2. Information We Collect
        </h2>

        <h3 className="text-ink-1 mt-6 mb-3 text-xl font-medium">
          2.1 Information You Provide
        </h3>
        <ul className="text-ink-2 ml-4 list-inside list-disc space-y-2">
          <li>
            <strong className="text-ink-1">Account Information:</strong> When
            you create an account, we collect your name, email address, and
            account identifier. Our authentication provider, Auth0, handles
            sign-in credentials. If you sign in with Google, we do not receive
            your Google password.
          </li>
          <li>
            <strong className="text-ink-1">Contact Information:</strong> When
            you contact us or sign up for notifications, we collect your email
            address and any information you choose to provide.
          </li>
          <li>
            <strong className="text-ink-1">Payment Information:</strong> For
            paid services, we collect billing details through our secure payment
            processors.
          </li>
          <li>
            <strong className="text-ink-1">Communication Data:</strong> When you
            communicate with us, we may keep records of those communications.
          </li>
        </ul>

        <h3 className="text-ink-1 mt-6 mb-3 text-xl font-medium">
          2.2 Information Collected Automatically
        </h3>
        <ul className="text-ink-2 ml-4 list-inside list-disc space-y-2">
          <li>
            <strong className="text-ink-1">Device Data:</strong> IoT device
            identifiers, GPS coordinates, sensor readings, and telemetry data
            you choose to transmit through our platform.
          </li>
          <li>
            <strong className="text-ink-1">Usage Data:</strong> Information
            about how you interact with our services, including access times,
            pages viewed, and features used.
          </li>
          <li>
            <strong className="text-ink-1">Log Data:</strong> Server logs that
            may include IP addresses, browser type, operating system, and
            referring URLs.
          </li>
          <li>
            <strong className="text-ink-1">
              Cookies and Similar Technologies:
            </strong>{" "}
            We use cookies and similar tracking technologies to enhance your
            experience.
          </li>
        </ul>
      </section>

      <section className="mb-10" aria-labelledby="google-data">
        <h2
          id="google-data"
          className="text-accent mb-4 text-2xl font-semibold"
        >
          Google Sign-In and Your Google Data
        </h2>
        <p className="text-ink-2 leading-relaxed">
          ModularIoT offers Google sign-in through Auth0. When you choose this
          option, Google provides basic identity information: your account
          identifier, name, email address, email verification status, and
          profile picture when available. These sign-in permissions do not give
          ModularIoT access to your Gmail messages, Google Drive files,
          contacts, or calendars.
        </p>
        <p className="text-ink-2 mt-4 leading-relaxed">
          We use this information to authenticate you, create or identify your
          ModularIoT account, display your profile, and associate your account
          with the organizations you are authorized to access. Auth0 processes
          this information to provide authentication; our hosting and database
          providers process account information to operate the service.
          Authorized organization administrators may see your name and email
          when managing membership and access.
        </p>
        <p className="text-ink-2 mt-4 leading-relaxed">
          Separately from Google sign-in, this website uses Google Analytics
          when analytics is enabled. Google receives website usage data such as
          page views, session activity, browser and device information,
          approximate location, and cookie-based identifiers to help us
          understand how the website is used. This includes visits to this
          privacy page. We do not send your Google sign-in profile or
          authentication tokens to Google Analytics.
        </p>
        <p className="text-ink-2 mt-4 leading-relaxed">
          Google sign-in information is used for account and service
          functionality, not sold or used for advertising or training
          general-purpose AI models. Account data is protected by the security
          measures described below and retained while needed to operate your
          account, provide support, and meet legal obligations.
        </p>
        <p className="text-ink-2 mt-4 leading-relaxed">
          You can revoke Google access in your{" "}
          <a
            href="https://myaccount.google.com/connections"
            className="text-accent hover:text-accent-strong"
          >
            Google Account connections
          </a>
          . Removing the sign-in connection stops automatic Google sign-in;
          revoking Google data access invalidates the associated Google tokens.
          You can choose to sign in again and reauthorize access. These actions
          do not automatically end an existing ModularIoT session or delete your
          ModularIoT account. Signing out of ModularIoT is separate from
          revoking access in Google. To request manual deletion of your account
          and stored Google profile information, email{" "}
          <a
            href="mailto:privacy@modulariot.com"
            className="text-accent hover:text-accent-strong"
          >
            privacy@modulariot.com
          </a>
          . Sending an email submits a request; it does not automatically delete
          data. We may verify your identity before handling the request.
          Information required for legal or security purposes may be retained as
          described in this policy.
        </p>
      </section>

      <section className="mb-10" aria-labelledby="trama">
        <h2 id="trama" className="text-accent mb-4 text-2xl font-semibold">
          ModularIoT Trama Desktop Application
        </h2>
        <p className="text-ink-2 leading-relaxed">
          ModularIoT Trama is a desktop application for boards with notes and
          live data. This section describes what Trama keeps on your computer
          and what it sends to us.
        </p>

        <h3 className="text-ink-1 mt-6 mb-3 text-xl font-medium">
          Account and Organization
        </h3>
        <p className="text-ink-2 leading-relaxed">
          To create an account or sign in, Trama sends your email address and
          password to Auth0, or uses another sign-in option such as Google.
          Trama does not store your password. When you create an organization in
          Trama, we receive its name and identifier.
        </p>

        <h3 className="text-ink-1 mt-6 mb-3 text-xl font-medium">
          Data Kept on Your Computer
        </h3>
        <ul className="text-ink-2 ml-4 list-inside list-disc space-y-2">
          <li>Boards are saved in project folders on your computer.</li>
          <li>
            Data source connections are saved in a local database. Their
            credentials are encrypted with a key kept in your operating
            system&apos;s credential store (macOS Keychain, Windows Credential
            Manager, or Secret Service on Linux).
          </li>
          <li>Your sign-in session is kept in the same credential store.</li>
        </ul>
        <p className="text-ink-2 mt-4 leading-relaxed">
          We do not receive your boards, connections, or credentials unless you
          share a board.
        </p>

        <h3 className="text-ink-1 mt-6 mb-3 text-xl font-medium">
          Shared Boards
        </h3>
        <p className="text-ink-2 leading-relaxed">
          When you share a board, Trama uploads to our sharing service the
          board, its images, a preview image, and the data source connections
          the board uses with their credentials. Trama lists those connections
          and credentials before you publish. The sharing service stores the
          credentials encrypted and uses them to run the board&apos;s queries
          for the people who can view it. If you invite people by email, we
          receive their email addresses. You can stop sharing a board at any
          time.
        </p>

        <h3 className="text-ink-1 mt-6 mb-3 text-xl font-medium">
          Usage Statistics
        </h3>
        <p className="text-ink-2 mb-4 leading-relaxed">
          While you are signed in with an organization, Trama sends usage counts
          to us at most once a day. We use them for your organization&apos;s
          Trama plan. Each report is linked to your account and organization and
          contains:
        </p>
        <ul className="text-ink-2 ml-4 list-inside list-disc space-y-2">
          <li>
            A random installation identifier that Trama creates on your
            computer.
          </li>
          <li>
            The Trama version, the operating system (macOS, Windows, or Linux),
            and the time of the report.
          </li>
          <li>
            Counts of boards, boards with queries, query nodes (in total and the
            highest number on one board), view nodes by type, note nodes, and
            shared boards.
          </li>
          <li>The shortest refresh interval set on a query.</li>
          <li>
            The number of AI application sessions started in Trama since the
            last report.
          </li>
        </ul>
        <p className="text-ink-2 mt-4 leading-relaxed">
          Reports contain only numbers. They do not include board titles or
          content, queries, connection details, or query results. You can turn
          them off in Trama&apos;s settings.
        </p>

        <h3 className="text-ink-1 mt-6 mb-3 text-xl font-medium">
          AI Applications
        </h3>
        <p className="text-ink-2 leading-relaxed">
          Trama does not call AI models and does not use AI API keys. You
          connect your own AI application, which reads and edits your boards
          through a server that Trama runs on your computer. The data that
          application reads from your boards is handled under the terms of its
          provider. Dictation on macOS uses on-device speech recognition, and
          the audio does not leave your computer.
        </p>

        <h3 className="text-ink-1 mt-6 mb-3 text-xl font-medium">Updates</h3>
        <p className="text-ink-2 leading-relaxed">
          Trama checks for updates when it starts and when you ask. It requests
          the latest release information from trama.modulariot.com. An update is
          installed only when you choose to install it.
        </p>
      </section>

      <section className="mb-10">
        <h2 className="text-accent mb-4 text-2xl font-semibold">
          3. How We Use Your Information
        </h2>
        <p className="text-ink-2 mb-4">We use the information we collect to:</p>
        <ul className="text-ink-2 ml-4 list-inside list-disc space-y-2">
          <li>Provide, maintain, and improve our IoT monitoring services</li>
          <li>Process your transactions and manage your account</li>
          <li>
            Send you technical notices, updates, security alerts, and support
            messages
          </li>
          <li>
            Respond to your comments, questions, and customer service requests
          </li>
          <li>
            Analyze usage patterns to enhance user experience and platform
            performance
          </li>
          <li>
            Detect, prevent, and address technical issues and security threats
          </li>
          <li>
            Comply with legal obligations and enforce our terms of service
          </li>
          <li>
            Send promotional communications (with your consent, where required)
          </li>
        </ul>
      </section>

      <section className="mb-10">
        <h2 className="text-accent mb-4 text-2xl font-semibold">
          4. Data Sharing and Disclosure
        </h2>
        <p className="text-ink-2 mb-4">
          We may share your information in the following circumstances:
        </p>
        <ul className="text-ink-2 ml-4 list-inside list-disc space-y-2">
          <li>
            <strong className="text-ink-1">Service Providers:</strong> With
            third-party vendors who perform services on our behalf (hosting,
            analytics, payment processing).
          </li>
          <li>
            <strong className="text-ink-1">Business Transfers:</strong> In
            connection with a merger, acquisition, or sale of assets.
          </li>
          <li>
            <strong className="text-ink-1">Legal Requirements:</strong> When
            required by law, court order, or governmental authority.
          </li>
          <li>
            <strong className="text-ink-1">Protection of Rights:</strong> To
            protect the rights, property, or safety of ModularIoT, our users, or
            others.
          </li>
          <li>
            <strong className="text-ink-1">With Your Consent:</strong> When you
            have given us explicit permission to share your information.
          </li>
        </ul>
        <p className="text-ink-2 mt-4">
          <strong className="text-ink-1">
            We do not sell your personal information to third parties.
          </strong>
        </p>
      </section>

      <section className="mb-10">
        <h2 className="text-accent mb-4 text-2xl font-semibold">
          5. Data Security
        </h2>
        <p className="text-ink-2 leading-relaxed">
          We implement industry-standard security measures to protect your data,
          including encryption in transit (TLS/SSL) and at rest, access
          controls, regular security audits, and secure data centers. However,
          no method of transmission over the Internet or electronic storage is
          100% secure, and we cannot guarantee absolute security.
        </p>
      </section>

      <section className="mb-10">
        <h2 className="text-accent mb-4 text-2xl font-semibold">
          6. Data Retention
        </h2>
        <p className="text-ink-2 leading-relaxed">
          We retain your personal information for as long as necessary to
          fulfill the purposes outlined in this Privacy Policy, unless a longer
          retention period is required by law. IoT telemetry data retention
          periods may vary based on your subscription plan and can be configured
          according to your preferences.
        </p>
      </section>

      <section className="mb-10">
        <h2 className="text-accent mb-4 text-2xl font-semibold">
          7. Your Rights and Choices
        </h2>
        <p className="text-ink-2 mb-4">
          Depending on your location, you may have the following rights:
        </p>
        <ul className="text-ink-2 ml-4 list-inside list-disc space-y-2">
          <li>
            <strong className="text-ink-1">Access:</strong> Request access to
            the personal information we hold about you.
          </li>
          <li>
            <strong className="text-ink-1">Correction:</strong> Request
            correction of inaccurate or incomplete data.
          </li>
          <li>
            <strong className="text-ink-1">Deletion:</strong> Request deletion
            of your personal information.
          </li>
          <li>
            <strong className="text-ink-1">Portability:</strong> Request a copy
            of your data in a structured, machine-readable format.
          </li>
          <li>
            <strong className="text-ink-1">Objection:</strong> Object to certain
            processing of your data.
          </li>
          <li>
            <strong className="text-ink-1">Withdrawal of Consent:</strong>{" "}
            Withdraw consent where processing is based on consent.
          </li>
        </ul>
        <p className="text-ink-2 mt-4">
          To exercise these rights, please contact us at{" "}
          <a
            href="mailto:privacy@modulariot.com"
            className="text-accent hover:text-accent-strong"
          >
            privacy@modulariot.com
          </a>
          .
        </p>
      </section>

      <section className="mb-10">
        <h2 className="text-accent mb-4 text-2xl font-semibold">
          8. International Data Transfers
        </h2>
        <p className="text-ink-2 leading-relaxed">
          Your information may be transferred to and processed in countries
          other than your country of residence. These countries may have
          different data protection laws. We ensure appropriate safeguards are
          in place for such transfers, including standard contractual clauses
          approved by relevant authorities.
        </p>
      </section>

      <section className="mb-10">
        <h2 className="text-accent mb-4 text-2xl font-semibold">
          9. Children&apos;s Privacy
        </h2>
        <p className="text-ink-2 leading-relaxed">
          Our services are not directed to individuals under the age of 16. We
          do not knowingly collect personal information from children. If you
          believe we have inadvertently collected information from a child,
          please contact us immediately, and we will take steps to delete such
          information.
        </p>
      </section>

      <section className="mb-10">
        <h2 className="text-accent mb-4 text-2xl font-semibold">
          10. Open Source Considerations
        </h2>
        <p className="text-ink-2 leading-relaxed">
          ModularIoT is an open-source platform. When you self-host our
          software, you are responsible for data collection and privacy
          practices on your own infrastructure. This Privacy Policy applies only
          to services hosted and operated directly by MicroboxLabs.
        </p>
      </section>

      <section className="mb-10">
        <h2 className="text-accent mb-4 text-2xl font-semibold">
          11. Changes to This Policy
        </h2>
        <p className="text-ink-2 leading-relaxed">
          We may update this Privacy Policy from time to time. We will notify
          you of any material changes by posting the new Privacy Policy on this
          page and updating the &quot;Last updated&quot; date. We encourage you
          to review this Privacy Policy periodically.
        </p>
      </section>

      <section className="mb-10">
        <h2 className="text-accent mb-4 text-2xl font-semibold">
          12. Contact Us
        </h2>
        <p className="text-ink-2 leading-relaxed">
          If you have any questions about this Privacy Policy or our data
          practices, please contact us:
        </p>
        <div className="bg-surface-2 border-hairline mt-4 rounded-lg border p-6">
          <p className="text-ink-1 font-semibold">MicroboxLabs</p>
          <p className="text-ink-2 mt-2">
            Email:{" "}
            <a
              href="mailto:privacy@modulariot.com"
              className="text-accent hover:text-accent-strong"
            >
              privacy@modulariot.com
            </a>
          </p>
          <p className="text-ink-2">
            General Inquiries:{" "}
            <a
              href="mailto:hello@modulariot.com"
              className="text-accent hover:text-accent-strong"
            >
              hello@modulariot.com
            </a>
          </p>
          <p className="text-ink-2">
            GitHub:{" "}
            <a
              href="https://github.com/microboxlabs"
              className="text-accent hover:text-accent-strong"
              target="_blank"
              rel="noopener noreferrer"
            >
              github.com/microboxlabs
            </a>
          </p>
        </div>
      </section>
    </LegalPageLayout>
  );
}
