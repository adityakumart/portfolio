import {
  IBooking,
  IRRDashboardCardKey,
  IRRWhatsAppConfig,
  IRRWhatsAppTemplateId,
} from '@portfolio/shared-types';
import { toast } from '@spartan-ng/hel/sonner';

export interface IRRCardWhatsAppAction {
  id: IRRWhatsAppTemplateId;
  label: string;
  shortLabel: string;
  icon: string;
}

const TEMPLATE_ACTION_META: Record<
  IRRWhatsAppTemplateId,
  { label: string; shortLabel: string; icon: string }
> = {
  new_booking: {
    label: 'Send Booking Confirmation',
    shortLabel: 'Confirm',
    icon: 'lucideCar',
  },
  active_reminder: {
    label: 'Remind Customer (Time Left)',
    shortLabel: 'Remind Customer',
    icon: 'lucideClock',
  },
  reserve_booking: {
    label: 'Send Advance Booking Receipt',
    shortLabel: 'Reserve Msg',
    icon: 'lucideCalendarClock',
  },
  reserve_intimation: {
    label: 'Remind Customer (Pickup Intimation)',
    shortLabel: 'Remind',
    icon: 'lucideBellRing',
  },
  pending_payment: {
    label: 'Remind Customer (Pending Dues)',
    shortLabel: 'Remind Payment',
    icon: 'lucideMessageSquare',
  },
  end_booking_invoice: {
    label: 'Send Tax Invoice (24h Link)',
    shortLabel: 'Send Invoice',
    icon: 'lucideReceipt',
  },
  booking_updated: {
    label: 'Send Booking Update',
    shortLabel: 'Update Msg',
    icon: 'lucideFileText',
  },
};

/**
 * Resolve manual WhatsApp quick-action buttons for a given dashboard card key
 * using the admin-configured `dashboardCards` multi-select, falling back to
 * `fallbackIds` when no templates are explicitly assigned to that card.
 */
export function resolveCardWhatsAppActions(
  config: IRRWhatsAppConfig | null | undefined,
  cardKey: IRRDashboardCardKey,
  fallbackIds: IRRWhatsAppTemplateId[],
): IRRCardWhatsAppAction[] {
  const templates = config?.templates;
  const matchedIds: IRRWhatsAppTemplateId[] = [];

  if (templates) {
    for (const id of Object.keys(templates) as IRRWhatsAppTemplateId[]) {
      const tpl = templates[id];
      if (tpl?.dashboardCards?.includes(cardKey)) {
        matchedIds.push(id);
      }
    }
  }

  const effectiveIds = matchedIds.length > 0 ? matchedIds : fallbackIds;

  return effectiveIds.map((id) => {
    const meta = TEMPLATE_ACTION_META[id];
    const customTitle = templates?.[id]?.name;
    return {
      id,
      label: customTitle || meta.label,
      shortLabel: meta.shortLabel,
      icon: meta.icon,
    };
  });
}

/**
 * Resolve manual WhatsApp quick-actions for the Active Rentals table row.
 * Always keeps the Active Bookings card actions (return reminder) and appends
 * Pending Payments actions (deduplicated) when the booking has pending dues.
 */
export function resolveActiveBookingTabWhatsAppActions(
  config: IRRWhatsAppConfig | null | undefined,
  booking: Pick<IBooking, 'pendingAmount'> | null | undefined,
): IRRCardWhatsAppAction[] {
  const actions = resolveCardWhatsAppActions(config, 'bookings', ['active_reminder']);
  const hasPending = Number(booking?.pendingAmount || 0) > 0;
  if (!hasPending) {
    return actions;
  }

  const pendingActions = resolveCardWhatsAppActions(config, 'payments', ['pending_payment']);
  const seen = new Set(actions.map((a) => a.id));
  for (const act of pendingActions) {
    if (!seen.has(act.id)) {
      seen.add(act.id);
      actions.push(act);
    }
  }
  return actions;
}

export interface WhatsAppPreviewFetcher {
  getWhatsAppPreview(
    bookingId: string,
    templateType: IRRWhatsAppTemplateId,
  ): Promise<{
    success: boolean;
    provider: string;
    directWhatsAppUrl: string;
    phone: string;
    customerName: string;
    invoiceLink?: string;
    autoSendEnabled?: boolean;
    templateEnabled?: boolean;
  }>;
}

/**
 * Surfaces non-blocking post-booking WhatsApp feedback after booking creation,
 * reservation creation, or completion. Respects `autoSendEnabled` so disabled
 * triggers in Admin suppress the prompt, and in `manual_only` gateway mode
 * offers a one-click toast action to launch WhatsApp Web (`wa.me`).
 */
export async function notifyPostBookingWhatsApp(
  rrApi: WhatsAppPreviewFetcher,
  booking: Pick<IBooking, 'id' | 'renterFirstName' | 'renterSecondName' | 'renterPhone'>,
  templateType: IRRWhatsAppTemplateId,
): Promise<void> {
  if (!booking?.id) return;
  try {
    const preview = await rrApi.getWhatsAppPreview(booking.id, templateType);
    if (!preview?.success || preview.autoSendEnabled === false) return;

    const labelMap: Record<IRRWhatsAppTemplateId, string> = {
      new_booking: 'Booking confirmation',
      active_reminder: 'Return reminder',
      reserve_booking: 'Advance reservation confirmation',
      reserve_intimation: 'Pickup intimation',
      pending_payment: 'Pending payment reminder',
      end_booking_invoice: '24-hour invoice link',
      booking_updated: 'Booking update notification',
    };
    const scenarioLabel = labelMap[templateType] || 'WhatsApp notification';
    const customer = preview.customerName || `${booking.renterFirstName || ''} ${booking.renterSecondName || ''}`.trim() || 'customer';

    if (preview.provider === 'manual_only' && preview.directWhatsAppUrl) {
      toast(`${scenarioLabel} ready for ${customer}`, {
        description: `Gateway is in Manual / wa.me mode (${preview.phone || booking.renterPhone || 'mobile'}).`,
        action: {
          label: 'Open WhatsApp',
          onClick: () => {
            if (typeof window !== 'undefined') {
              window.open(preview.directWhatsAppUrl, '_blank');
            }
          },
        },
      });
    } else {
      toast.info(`${scenarioLabel} queued for ${customer} via ${preview.provider}.`);
    }
  } catch {
    // Non-blocking: never fail booking flow if preview endpoint is unavailable
  }
}
