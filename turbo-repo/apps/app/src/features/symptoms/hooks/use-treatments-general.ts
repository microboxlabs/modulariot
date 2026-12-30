"use client";

import useSWR from "swr";
import type { TreatmentsGeneralResponseItem } from "@/app/api/treatments/general/route.type";

/** The case could not be read; `status` tells a missing case (404) from a failure. */
export class TreatmentFetchError extends Error {
  constructor(readonly status: number) {
    super("Failed to fetch treatment data");
    this.name = "TreatmentFetchError";
  }
}

async function fetchTreatment(
  url: string
): Promise<TreatmentsGeneralResponseItem> {
  const response = await fetch(url);
  if (!response.ok) throw new TreatmentFetchError(response.status);
  return response.json();
}

export function useTreatmentsGeneral(id?: string) {
  const { data, isLoading, isValidating, error, mutate } = useSWR<
    TreatmentsGeneralResponseItem,
    Error
  >(id ? `/app/api/treatments/general?id=${id}` : null, fetchTreatment);
  return {
    treatmentData: data ?? null,
    loading: isLoading,
    error: error ?? null,
    notFound: error instanceof TreatmentFetchError && error.status === 404,
    retrying: isValidating,
    retry: () => void mutate(),
  };
}
