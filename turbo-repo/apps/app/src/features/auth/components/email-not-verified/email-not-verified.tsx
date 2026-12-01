"use client";

import { signOut } from "next-auth/react";
import { Button } from "flowbite-react";
import { HiOutlineMail } from "react-icons/hi";
import { IconTile } from "@/features/common/components/icon-tile/icon-tile";

interface EmailNotVerifiedProps {
  readonly title: string;
  readonly body: string;
  readonly signInAgain: string;
}

/** Shown when the modulith answers `email_not_verified`: the email must be confirmed before signing in again. */
export function EmailNotVerified({
  title,
  body,
  signInAgain,
}: EmailNotVerifiedProps) {
  return (
    <div
      data-testid="email-not-verified"
      className="mx-auto flex w-full max-w-xl flex-col gap-4 px-4 pt-16"
    >
      <div className="flex items-center gap-3">
        <IconTile icon={HiOutlineMail} />
        <div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">
            {title}
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">{body}</p>
        </div>
      </div>
      <div>
        <Button
          color="blue"
          size="sm"
          onClick={() => signOut({ callbackUrl: "/app" })}
        >
          {signInAgain}
        </Button>
      </div>
    </div>
  );
}
