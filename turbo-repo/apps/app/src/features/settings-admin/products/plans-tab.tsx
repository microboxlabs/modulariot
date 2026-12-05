"use client";

import { useMemo, useState } from "react";
import { Alert, Button } from "flowbite-react";
import {
  HiOutlineAdjustments,
  HiOutlineCollection,
  HiPlus,
} from "react-icons/hi";
import { toast } from "sonner";
import ConfirmationModal from "@/features/common/components/confirmation-modal/confirmation-modal";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr, trDynamic } from "@/features/i18n/tr.service";
import { useAmountFormat } from "./amount-format";
import OfferFormModal from "./offer-form-modal";
import PlanCard from "./plan-card";
import PricesModal from "./prices-modal";
import {
  refusalText,
  useCurrencies,
  useOffers,
  usePrices,
} from "./products-api";
import type { CurrencyDecimals } from "./products-form";
import { sortOffers, type OfferStateFilter } from "./products-view";
import type { Currency, Offer, Product } from "./products.types";
import { CARD_GRID, EmptyCard, EmptyState, Loading } from "./products-ui";

interface PlansTabProps {
  readonly product: Product;
  readonly state: OfferStateFilter;
  /** The page's "new plan" button was pressed. */
  readonly creating: boolean;
  readonly onCreate: () => void;
  readonly onCreatingDone: () => void;
  /** Opens Límites y funciones. */
  readonly onDefine: () => void;
  /** `pages.userSettings.products` subtree. */
  readonly dict: I18nRecord;
  readonly lang: string;
}

/** Each plan with its prices, limits and features; plans are created, edited and archived here. */
export default function PlansTab({
  product,
  state,
  creating,
  onCreate,
  onCreatingDone,
  onDefine,
  dict,
  lang,
}: PlansTabProps) {
  const plansDict = (dict?.plans as I18nRecord) ?? {};
  const currencyDict = (dict?.currency as I18nRecord) ?? {};
  const { offers, isLoading, error, create, update, setArchived } = useOffers(
    product.code
  );
  const { currencies } = useCurrencies();
  const { decimals } = useAmountFormat(lang);
  const [editing, setEditing] = useState<Offer | null>(null);
  const [archiving, setArchiving] = useState<Offer | null>(null);
  const [busy, setBusy] = useState(false);
  const shown = useMemo(() => sortOffers(offers, state), [offers, state]);
  const nextOrder =
    offers.reduce((max, offer) => Math.max(max, offer.sortOrder), 0) + 1;
  const hasDefinitions =
    product.limitDefinitions.length > 0 ||
    product.featureDefinitions.length > 0;

  const toggleArchived = async (offer: Offer) => {
    setBusy(true);
    try {
      await setArchived(offer.code, !offer.archived);
      toast.success(
        trDynamic(
          offer.archived ? "unarchivedToast" : "archivedToast",
          plansDict,
          {
            name: offer.name,
          }
        )
      );
      setArchiving(null);
    } catch (err) {
      toast.error(refusalText(err, tr("archiveError", plansDict)));
    } finally {
      setBusy(false);
    }
  };

  const archive = (offer: Offer) => {
    if (offer.archived) void toggleArchived(offer);
    else setArchiving(offer);
  };

  if (isLoading) return <Loading />;
  if (error) {
    return (
      <Alert color="failure">
        {refusalText(error, tr("loadError", plansDict))}
      </Alert>
    );
  }

  return (
    <>
      {offers.length === 0 && !hasDefinitions && (
        <EmptyState
          icon={HiOutlineAdjustments}
          title={tr("noDefinitionsTitle", plansDict)}
          body={tr("noDefinitionsBody", plansDict)}
          actions={
            <>
              <Button size="sm" color="blue" onClick={onDefine}>
                {tr("defineAction", plansDict)}
              </Button>
              <Button size="sm" color="light" onClick={onCreate}>
                {tr("createAnyway", plansDict)}
              </Button>
            </>
          }
        />
      )}
      {offers.length === 0 && hasDefinitions && (
        <EmptyState
          icon={HiOutlineCollection}
          title={tr("emptyTitle", plansDict)}
          body={tr("emptyBody", plansDict)}
          actions={
            <Button size="sm" color="blue" onClick={onCreate}>
              <HiPlus className="mr-1 h-4 w-4" />
              {tr("add", plansDict)}
            </Button>
          }
        />
      )}
      {offers.length > 0 && shown.length === 0 && (
        <EmptyCard>{tr("noMatches", plansDict)}</EmptyCard>
      )}
      {shown.length > 0 && (
        <div className={CARD_GRID}>
          {shown.map((offer) => (
            <PlanItem
              key={offer.code}
              product={product}
              offer={offer}
              currencies={currencies}
              decimals={decimals}
              onEdit={() => setEditing(offer)}
              onArchive={() => archive(offer)}
              dict={plansDict}
              currencyDict={currencyDict}
              lang={lang}
            />
          ))}
        </div>
      )}

      <OfferFormModal
        show={creating || editing !== null}
        editing={editing}
        limitDefinitions={product.limitDefinitions}
        featureDefinitions={product.featureDefinitions}
        nextOrder={nextOrder}
        currencies={currencies}
        lang={lang}
        currencyDict={currencyDict}
        onClose={() => {
          setEditing(null);
          onCreatingDone();
        }}
        onCreate={create}
        onUpdate={update}
        dict={plansDict}
      />
      <ConfirmationModal
        isOpen={archiving !== null}
        onClose={() => setArchiving(null)}
        onConfirm={() => {
          if (archiving) void toggleArchived(archiving);
        }}
        title={tr("archiveTitle", plansDict, { name: archiving?.name ?? "" })}
        description={tr("archiveBody", plansDict)}
        confirmLabel={tr("archive", plansDict)}
        variant="warning"
        isProcessing={busy}
      />
    </>
  );
}

function PlanItem({
  product,
  offer,
  currencies,
  decimals,
  onEdit,
  onArchive,
  dict,
  currencyDict,
  lang,
}: Readonly<{
  product: Product;
  offer: Offer;
  currencies: readonly Currency[];
  decimals: CurrencyDecimals;
  onEdit: () => void;
  onArchive: () => void;
  dict: I18nRecord;
  currencyDict: I18nRecord;
  lang: string;
}>) {
  const { prices, isLoading, error, save } = usePrices(
    product.code,
    offer.code
  );
  const [editingPrices, setEditingPrices] = useState(false);
  return (
    <>
      <PlanCard
        offer={offer}
        limitDefinitions={product.limitDefinitions}
        featureDefinitions={product.featureDefinitions}
        prices={prices}
        pricesLoading={isLoading}
        pricesError={error}
        decimals={decimals}
        onEdit={onEdit}
        onEditPrices={() => setEditingPrices(true)}
        onArchive={onArchive}
        dict={dict}
        lang={lang}
      />
      <PricesModal
        offer={editingPrices ? offer : null}
        prices={prices}
        currencies={currencies}
        lang={lang}
        onClose={() => setEditingPrices(false)}
        onSave={save}
        dict={dict}
        currencyDict={currencyDict}
      />
    </>
  );
}
