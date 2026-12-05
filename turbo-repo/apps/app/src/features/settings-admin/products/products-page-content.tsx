"use client";

import { useMemo, useState } from "react";
import { Alert, Button } from "flowbite-react";
import { HiOutlineCube, HiPlus } from "react-icons/hi";
import CatalogTable from "@/features/common/components/catalog-table";
import FilterSearch from "@/features/common/components/filter-search";
import LayoutToggle, {
  type CatalogLayout,
} from "@/features/common/components/layout-toggle";
import SettingsPageShell from "@/features/common/components/settings-page-shell";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import { useAmountFormat } from "./amount-format";
import { ProductCard, ProductRow } from "./product-card";
import ProductFormModal from "./product-form-modal";
import { productUpdate, refusalText, useProducts } from "./products-api";
import {
  filterProducts,
  NO_PRODUCT_FILTERS,
  type ProductFilters,
} from "./products-view";
import type {
  Product,
  ProductStatus,
  UpdateProductRequest,
} from "./products.types";
import {
  CARD_GRID,
  EmptyCard,
  EmptyState,
  Loading,
  PlatformOwnerOnly,
  SingleFilter,
} from "./products-ui";
import { useStoredLayout } from "./use-stored-layout";

interface ProductsPageContentProps {
  /** `pages.userSettings` subtree. */
  readonly dict: I18nRecord;
  readonly rootDict: I18nRecord;
  readonly lang: string;
}

/** Settings › Products: every product of the platform, for platform owners. */
export default function ProductsPageContent({
  dict,
  rootDict,
  lang,
}: ProductsPageContentProps) {
  const productsDict = (dict?.products as I18nRecord) ?? {};
  const [filters, setFilters] = useState<ProductFilters>(NO_PRODUCT_FILTERS);
  const [layout, setLayout] = useStoredLayout("products", "cards");
  const [formOpen, setFormOpen] = useState(false);

  const statusOptions = (["ACTIVE", "ARCHIVED"] as const).map((status) => ({
    value: status,
    label: trDynamic(`statuses.${status}`, productsDict),
  }));

  return (
    <SettingsPageShell
      breadcrumbDict={dict?.breadcrumb as I18nRecord}
      lang={lang}
      path={["user", "settings", "products"]}
      icon={HiOutlineCube}
      title={tr("title", productsDict)}
      description={tr("description", productsDict)}
      filters={
        <div className="flex flex-wrap items-center gap-2">
          <FilterSearch
            value={filters.text}
            onChange={(text) => setFilters({ ...filters, text })}
            label={tr("search", productsDict)}
            placeholder={tr("search", productsDict)}
          />
          <SingleFilter
            id="product-status"
            label={tr("filters.status", productsDict)}
            options={statusOptions}
            value={filters.status}
            onChange={(status) =>
              setFilters({ ...filters, status: status as "" | ProductStatus })
            }
            rootDict={rootDict}
          />
        </div>
      }
      actions={
        <div className="flex shrink-0 items-center gap-2">
          <LayoutToggle
            layout={layout}
            labels={{
              cards: tr("viewCards", productsDict),
              list: tr("viewList", productsDict),
            }}
            onLayout={setLayout}
          />
          <Button size="sm" color="blue" onClick={() => setFormOpen(true)}>
            <HiPlus className="mr-1 h-4 w-4" />
            {tr("add", productsDict)}
          </Button>
        </div>
      }
    >
      <PlatformOwnerOnly dict={productsDict}>
        <ProductsCatalog
          filters={filters}
          layout={layout}
          formOpen={formOpen}
          onOpenForm={() => setFormOpen(true)}
          onCloseForm={() => setFormOpen(false)}
          dict={productsDict}
          lang={lang}
        />
      </PlatformOwnerOnly>
    </SettingsPageShell>
  );
}

function ProductsCatalog({
  filters,
  layout,
  formOpen,
  onOpenForm,
  onCloseForm,
  dict,
  lang,
}: Readonly<{
  filters: ProductFilters;
  layout: CatalogLayout;
  formOpen: boolean;
  onOpenForm: () => void;
  onCloseForm: () => void;
  dict: I18nRecord;
  lang: string;
}>) {
  const { products, isLoading, error, create, update } = useProducts();
  const { format } = useAmountFormat(lang);
  const visible = useMemo(
    () => filterProducts(products, filters),
    [products, filters]
  );
  const save = (product: Product, patch: Partial<UpdateProductRequest>) =>
    update(product.code, productUpdate(product, patch));

  return (
    <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-1 pb-1">
      {error && (
        <Alert color="failure">
          {refusalText(error, tr("loadError", dict))}
        </Alert>
      )}
      {isLoading && <Loading />}
      {!isLoading && products.length > 0 && visible.length === 0 && (
        <EmptyCard>{tr("noMatches", dict)}</EmptyCard>
      )}
      {!isLoading && !error && products.length === 0 && (
        <EmptyState
          icon={HiOutlineCube}
          title={tr("emptyTitle", dict)}
          body={tr("emptyBody", dict)}
          actions={
            <Button size="sm" color="blue" onClick={onOpenForm}>
              <HiPlus className="mr-1 h-4 w-4" />
              {tr("add", dict)}
            </Button>
          }
        />
      )}
      {!isLoading && visible.length > 0 && layout === "cards" && (
        <div className={CARD_GRID}>
          {visible.map((product) => (
            <ProductCard
              key={product.code}
              product={product}
              onSave={save}
              format={format}
              dict={dict}
              lang={lang}
            />
          ))}
        </div>
      )}
      {!isLoading && visible.length > 0 && layout === "list" && (
        <CatalogTable
          columns={[
            tr("columns.name", dict),
            tr("columns.description", dict),
            tr("columns.plans", dict),
            tr("columns.organizations", dict),
            tr("columns.subscriptions", dict),
            tr("columns.revenue", dict),
            tr("columns.status", dict),
          ]}
        >
          {visible.map((product) => (
            <ProductRow
              key={product.code}
              product={product}
              onSave={save}
              format={format}
              dict={dict}
              lang={lang}
            />
          ))}
        </CatalogTable>
      )}
      <ProductFormModal
        show={formOpen}
        onClose={onCloseForm}
        onCreate={create}
        dict={dict}
      />
    </div>
  );
}
