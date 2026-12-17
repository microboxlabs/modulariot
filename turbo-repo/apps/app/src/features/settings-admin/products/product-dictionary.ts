import { createContext, useContext } from "react";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";

export const ProductDictionary = createContext<I18nRecord>({});

export function useProductDictionary() {
  return useContext(ProductDictionary);
}
