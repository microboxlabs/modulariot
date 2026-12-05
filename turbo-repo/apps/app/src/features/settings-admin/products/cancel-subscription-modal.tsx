"use client";

import { useState } from "react";
import { Label, Textarea } from "flowbite-react";
import { toast } from "sonner";
import ConfirmationModal from "@/features/common/components/confirmation-modal/confirmation-modal";
import type { I18nRecord } from "@/features/i18n/i18n.service.types";
import { tr } from "@/features/i18n/tr.service";
import { cancelSubscription, refusalText } from "./products-api";
import { toCancelReason } from "./products-form";
import { formatDate } from "./products-view";
import type { Subscriber } from "./products.types";
import { ErrorText } from "./products-ui";

interface CancelSubscriptionModalProps {
  readonly product: string;
  /** The subscriber whose subscription is canceled; null closes the dialog. */
  readonly subscriber: Subscriber | null;
  readonly onClose: () => void;
  readonly onCanceled: () => void;
  /** `products.subscriber` subtree. */
  readonly dict: I18nRecord;
  readonly lang: string;
}

/** Cancels a customer's subscription at the provider, with a required reason. */
export default function CancelSubscriptionModal(
  props: CancelSubscriptionModalProps
) {
  if (!props.subscriber?.subscription) return null;
  return <CancelDialog key={props.subscriber.subscription.id} {...props} />;
}

function CancelDialog({
  product,
  subscriber,
  onClose,
  onCanceled,
  dict,
  lang,
}: CancelSubscriptionModalProps) {
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!subscriber?.subscription) return null;
  const subscription = subscriber.subscription;
  const org = subscriber.organization.name;
  const activeOffer = subscriber.plan.offer;
  const plan =
    activeOffer?.code === subscription.offer
      ? activeOffer.name
      : subscription.offer;
  const description = subscription.paidUntil
    ? tr("cancelBody", dict, {
        plan,
        date: formatDate(subscription.paidUntil, lang),
      })
    : tr("cancelBodyWithoutPaidPeriod", dict, { plan });

  const confirm = async () => {
    const valid = toCancelReason(reason);
    if (valid === null) {
      setProblem(tr("reasonError", dict));
      return;
    }
    setProblem(null);
    setBusy(true);
    try {
      await cancelSubscription(product, subscription.id, valid);
      toast.success(tr("canceled", dict, { org }));
      onCanceled();
      onClose();
    } catch (error) {
      setProblem(refusalText(error, tr("cancelError", dict)));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ConfirmationModal
      aboveDrawer
      isOpen
      onClose={onClose}
      onConfirm={() => void confirm()}
      title={tr("cancelTitle", dict, { org })}
      description={description}
      confirmLabel={tr("confirmCancel", dict)}
      isProcessing={busy}
      size="lg"
    >
      <div className="mt-4 flex flex-col gap-2">
        <Label htmlFor="cancel-reason">{tr("reason", dict)}</Label>
        <Textarea
          id="cancel-reason"
          rows={3}
          maxLength={500}
          value={reason}
          disabled={busy}
          onChange={(e) => {
            setReason(e.target.value);
            setProblem(null);
          }}
        />
        {problem && <ErrorText>{problem}</ErrorText>}
      </div>
    </ConfirmationModal>
  );
}
