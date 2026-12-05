"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Alert, Button } from "flowbite-react";
import { HiOutlineCube, HiPencil, HiPlus } from "react-icons/hi";
import CatalogTable from "@/features/common/components/catalog-table";
import FilterSearch from "@/features/common/components/filter-search";
import LayoutToggle, {
  type CatalogLayout,
} from "@/features/common/components/layout-toggle";
import SettingsPageShell from "@/features/common/components/settings-page-shell";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import ProductFormModal from "./product-form-modal";
import { refusalText, useProducts } from "./products-api";
import {
  filterProducts,
  formatDate,
  NO_PRODUCT_FILTERS,
  type ProductFilters,
} from "./products-view";
import type { Product, ProductStatus } from "./products.types";
import {
  EmptyCard,
  Loading,
  PlatformOwnerOnly,
  SingleFilter,
  StateBadge,
} from "./products-ui";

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
  const [layout, setLayout] = useState<CatalogLayout>("cards");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);

  const statusOptions = (["ACTIVE", "ARCHIVED"] as const).map((status) => ({
    value: status,
    label: trDynamic(`statuses.${status}`, productsDict),
  }));

  const openForm = (product: Product | null) => {
    setEditing(product);
    setFormOpen(true);
  };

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
          <Button size="sm" color="blue" onClick={() => openForm(null)}>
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
          onEdit={openForm}
          formOpen={formOpen}
          editing={editing}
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
  onEdit,
  formOpen,
  editing,
  onCloseForm,
  dict,
  lang,
}: Readonly<{
  filters: ProductFilters;
  layout: CatalogLayout;
  onEdit: (product: Product) => void;
  formOpen: boolean;
  editing: Product | null;
  onCloseForm: () => void;
  dict: I18nRecord;
  lang: string;
}>) {
  const { products, isLoading, error, create, update } = useProducts();
  const visible = useMemo(
    () => filterProducts(products, filters),
    [products, filters]
  );
  const filtered = filters.status !== "" || filters.text.trim() !== "";

  return (
    <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-1 pb-1">
      {error && (
        <Alert color="failure">
          {refusalText(error, tr("loadError", dict))}
        </Alert>
      )}
      {isLoading && <Loading />}
      {!isLoading && !error && visible.length === 0 && (
        <EmptyCard>
          {filtered ? tr("noMatches", dict) : tr("empty", dict)}
        </EmptyCard>
      )}
      {!isLoading && visible.length > 0 && (
        <ProductsList
          products={visible}
          layout={layout}
          onEdit={onEdit}
          dict={dict}
          lang={lang}
        />
      )}
      <ProductFormModal
        show={formOpen}
        editing={editing}
        onClose={onCloseForm}
        onCreate={create}
        onUpdate={update}
        dict={dict}
      />
    </div>
  );
}

function productHref(lang: string, product: Product): string {
  return `/${lang}/users/settings/products/${encodeURIComponent(product.code)}`;
}

function ProductsList({
  products,
  layout,
  onEdit,
  dict,
  lang,
}: Readonly<{
  products: readonly Product[];
  layout: CatalogLayout;
  onEdit: (product: Product) => void;
  dict: I18nRecord;
  lang: string;
}>) {
  const status = (product: Product) => (
    <StateBadge active={product.status === "ACTIVE"}>
      {trDynamic(`statuses.${product.status}`, dict)}
    </StateBadge>
  );
  const editButton = (product: Product) => (
    <Button size="xs" color="light" onClick={() => onEdit(product)}>
      <HiPencil className="mr-1 h-3.5 w-3.5" />
      {tr("edit", dict)}
    </Button>
  );

  if (layout === "list") {
    return (
      <CatalogTable
        columns={[
          tr("columns.name", dict),
          tr("columns.code", dict),
          tr("columns.description", dict),
          tr("columns.status", dict),
          tr("columns.updated", dict),
          "",
        ]}
      >
        {products.map((product) => (
          <tr
            key={product.code}
            className="border-t border-gray-200 dark:border-gray-700"
          >
            <td className="px-4 py-2">
              <Link
                href={productHref(lang, product)}
                className="font-medium text-gray-900 hover:underline dark:text-white"
              >
                {product.name}
              </Link>
            </td>
            <td className="px-4 py-2 font-mono text-xs">{product.code}</td>
            <td className="max-w-md truncate px-4 py-2">
              {product.description ?? "—"}
            </td>
            <td className="px-4 py-2">{status(product)}</td>
            <td className="px-4 py-2">{formatDate(product.updatedAt, lang)}</td>
            <td className="px-4 py-2 text-right">{editButton(product)}</td>
          </tr>
        ))}
      </CatalogTable>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
      {products.map((product) => (
        <div
          key={product.code}
          className="flex flex-col gap-3 rounded-lg border border-gray-200 bg-white p-4 dark:border-gray-700 dark:bg-gray-800"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <Link
                href={productHref(lang, product)}
                className="text-base font-semibold text-gray-900 hover:underline dark:text-white"
              >
                {product.name}
              </Link>
              <p className="truncate font-mono text-xs text-gray-500 dark:text-gray-400">
                {product.code}
              </p>
            </div>
            {status(product)}
          </div>
          <p className="line-clamp-2 min-h-10 text-sm text-gray-600 dark:text-gray-300">
            {product.description ?? "—"}
          </p>
          <div className="flex items-center justify-between gap-2">
            <Button
              as={Link}
              href={productHref(lang, product)}
              size="xs"
              color="blue"
            >
              {tr("open", dict)}
            </Button>
            {editButton(product)}
          </div>
        </div>
      ))}
    </div>
  );
}
