"use client";

import { Button } from "flowbite-react";
import { useParams } from "next/navigation";
import { ACCESS_UNAVAILABLE_DIGEST } from "@/features/auth/access/access-control";

const COPY = {
  es: {
    access: "No pudimos verificar tu acceso",
    page: "No pudimos cargar esta página",
    body: "Reintenta en unos segundos.",
    retry: "Reintentar",
  },
  en: {
    access: "We could not verify your access",
    page: "We could not load this page",
    body: "Try again in a few seconds.",
    retry: "Retry",
  },
} as const;

export default function SecuredError({
  error,
  retry,
}: Readonly<{ error: unknown; retry: () => void }>) {
  const accessUnavailable =
    error instanceof Error &&
    "digest" in error &&
    error.digest === ACCESS_UNAVAILABLE_DIGEST;
  const { lang } = useParams<{ lang: string }>();
  const copy = lang === "es" ? COPY.es : COPY.en;
  return (
    <div
      data-testid={accessUnavailable ? "access-unavailable" : "page-error"}
      className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center"
    >
      <h1 className="text-3xl font-semibold text-gray-900 dark:text-white">
        {accessUnavailable ? copy.access : copy.page}
      </h1>
      <p className="max-w-xl text-gray-600 dark:text-gray-300">{copy.body}</p>
      <Button onClick={retry}>{copy.retry}</Button>
    </div>
  );
}
