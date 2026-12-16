import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ACCESS_UNAVAILABLE_DIGEST } from "@/features/auth/access/access-control";
import SecuredError from "./error";

const { useParams } = vi.hoisted(() => ({ useParams: vi.fn() }));
vi.mock("next/navigation", () => ({ useParams }));

afterEach(cleanup);

describe("secured page errors", () => {
  it("retries the server render when the access check failed", () => {
    useParams.mockReturnValue({ lang: "es" });
    const error = Object.assign(new Error("Server Components render"), {
      digest: ACCESS_UNAVAILABLE_DIGEST,
    });
    const retry = vi.fn();
    render(<SecuredError error={error} retry={retry} />);

    expect(screen.getByRole("heading")).toHaveTextContent(
      "No pudimos verificar tu acceso"
    );
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it.each([new Error("private details"), null])(
    "shows a generic message for other failures (%s)",
    (error) => {
      useParams.mockReturnValue({ lang: "en" });
      render(<SecuredError error={error} retry={vi.fn()} />);

      expect(screen.getByRole("heading")).toHaveTextContent(
        "We could not load this page"
      );
      expect(screen.queryByText(/access|private details/i)).toBeNull();
      expect(screen.getByRole("button", { name: "Retry" })).toBeEnabled();
    }
  );
});
