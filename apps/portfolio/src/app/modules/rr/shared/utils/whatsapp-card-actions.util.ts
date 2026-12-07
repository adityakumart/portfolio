import {
  IRRDashboardCardKey,
  IRRWhatsAppConfig,
  IRRWhatsAppTemplateId,
} from '@portfolio/shared-types';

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
