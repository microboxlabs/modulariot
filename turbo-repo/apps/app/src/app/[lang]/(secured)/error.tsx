"use client";

import { Button } from "flowbite-react";
import { useParams } from "next/navigation";

const COPY = {
  es: {
    title: "No pudimos verificar tu acceso",
    body: "El servicio no respondió. Reintenta en unos segundos.",
    retry: "Reintentar",
  },
  en: {
    title: "We could not verify your access",
    body: "The service did not respond. Try again in a few seconds.",
    retry: "Retry",
  },
} as const;

/** A secured page failed to render, typically because the backend was unreachable: offers a retry instead of a redirect. */
export default function SecuredError({
  reset,
}: Readonly<{ error: Error; reset: () => void }>) {
  const { lang } = useParams<{ lang: string }>();
  const copy = lang === "es" ? COPY.es : COPY.en;
  return (
    <div
      data-testid="access-unavailable"
      className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center"
    >
      <h1 className="text-3xl font-semibold text-gray-900 dark:text-white">
        {copy.title}
      </h1>
      <p className="max-w-xl text-gray-600 dark:text-gray-300">{copy.body}</p>
      <Button onClick={reset}>{copy.retry}</Button>
    </div>
  );
}
