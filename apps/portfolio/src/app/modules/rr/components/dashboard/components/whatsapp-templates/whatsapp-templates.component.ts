import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HlmButtonImports } from '@spartan-ng/hel/button';
import { HlmInputImports } from '@spartan-ng/hel/input';
import { HlmLabelImports } from '@spartan-ng/hel/label';
import { HlmCardImports } from '@spartan-ng/hel/card';
import { HlmBadgeImports } from '@spartan-ng/hel/badge';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import {
  lucideMessageSquare,
  lucideSettings,
  lucideClock,
  lucideCheckCircle2,
  lucideAlertTriangle,
  lucideSend,
  lucideCopy,
  lucideRotateCcw,
  lucideSave,
  lucideRefreshCw,
  lucideCar,
  lucideCalendarClock,
  lucideReceipt,
  lucideShieldCheck,
  lucideZap,
  lucidePhone,
  lucideCheck,
  lucideLayoutGrid,
  lucideKey,
  lucideFileText,
} from '@ng-icons/lucide';
import { toast } from '@spartan-ng/hel/sonner';
import {
  IRRWhatsAppConfig,
  IRRWhatsAppTemplateId,
  IRRWhatsAppTemplate,
  IRRDashboardCardKey,
  DEFAULT_RR_WHATSAPP_CONFIG,
} from '@portfolio/shared-types';
import { RRApiService } from '../../../../services/rr-api.service';

@Component({
  selector: 'app-rr-whatsapp-templates',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    HlmButtonImports,
    HlmInputImports,
    HlmLabelImports,
    HlmCardImports,
    HlmBadgeImports,
    NgIconComponent,
  ],
  providers: [
    provideIcons({
      lucideMessageSquare,
      lucideSettings,
      lucideClock,
      lucideCheckCircle2,
      lucideAlertTriangle,
      lucideSend,
      lucideCopy,
      lucideRotateCcw,
      lucideSave,
      lucideRefreshCw,
      lucideCar,
      lucideCalendarClock,
      lucideReceipt,
      lucideShieldCheck,
      lucideZap,
      lucidePhone,
      lucideCheck,
      lucideLayoutGrid,
      lucideKey,
      lucideFileText,
    }),
  ],
  templateUrl: './whatsapp-templates.component.html',
})
export class RRWhatsAppTemplatesComponent implements OnInit {
  private rrApi = inject(RRApiService);

  isLoading = signal(true);
  isSaving = signal(false);
  isTesting = signal(false);
  isSweeping = signal(false);
  activeTab = signal<'templates' | 'automation' | 'gateway'>('templates');

  config: IRRWhatsAppConfig = JSON.parse(JSON.stringify(DEFAULT_RR_WHATSAPP_CONFIG));
  selectedTemplateId = signal<IRRWhatsAppTemplateId>('new_booking');
  showRawPreview = signal<boolean>(false);

  // Test console
  testPhone = signal<string>('');
  testMessage = signal<string>('Hello from RoadReady! This is a test WhatsApp notification.');

  readonly templateTypes: {
    id: IRRWhatsAppTemplateId;
    label: string;
    icon: string;
    placementBadge: string;
    triggerNote: string;
  }[] = [
    {
      id: 'new_booking',
      label: 'New Booking Confirmation',
      icon: 'lucideCar',
      placementBadge: 'On New Booking',
      triggerNote: 'Auto-sent to customer mobile on successful new booking',
    },
    {
      id: 'active_reminder',
      label: 'Active Booking Return Reminder',
      icon: 'lucideClock',
      placementBadge: 'Dashboard → Active Bookings',
      triggerNote: 'Manual from Active Bookings card actions, or auto 4h before return',
    },
    {
      id: 'reserve_booking',
      label: 'Advance Reservation Confirmation',
      icon: 'lucideCalendarClock',
      placementBadge: 'On Advance Reserve',
      triggerNote: 'Auto-sent to customer mobile on successful advance booking',
    },
    {
      id: 'reserve_intimation',
      label: 'Reserve Intimation (Pickup)',
      icon: 'lucideCalendarClock',
      placementBadge: 'Dashboard → Reserved Fleet',
      triggerNote: 'Manual from Reserved Fleet card actions, or auto 12h & 4h before pickup',
    },
    {
      id: 'pending_payment',
      label: 'Pending Amount Due Reminder',
      icon: 'lucideAlertTriangle',
      placementBadge: 'Dashboard → Pending Payments',
      triggerNote: 'Manual from Pending Payments card actions, or auto every 4h till return',
    },
    {
      id: 'end_booking_invoice',
      label: 'End Booking Tax Invoice (24h Link)',
      icon: 'lucideReceipt',
      placementBadge: 'On End Booking (24h Invoice)',
      triggerNote: 'Auto-sent on end booking with 24h invoice link (+ Invoice Viewer / History)',
    },
    {
      id: 'booking_updated',
      label: 'Booking Update Confirmation',
      icon: 'lucideFileText',
      placementBadge: 'On Modify / Update Save',
      triggerNote: 'Auto-sent to customer mobile when booking or reservation details are updated and saved',
    },
  ];

  readonly dashboardCardOptions: { key: IRRDashboardCardKey; label: string; icon: string }[] = [
    { key: 'bookings', label: 'Active Bookings', icon: 'lucideKey' },
    { key: 'reserved', label: 'Reserved Fleet', icon: 'lucideCalendarClock' },
    { key: 'payments', label: 'Pending Payments', icon: 'lucideAlertTriangle' },
  ];

  private readonly supportedBookingCardKeys = new Set<IRRDashboardCardKey>([
    'bookings',
    'reserved',
    'payments',
  ]);

  getSelectedBookingCardsCount(tpl: IRRWhatsAppTemplate | null | undefined): number {
    if (!tpl?.dashboardCards?.length) return 0;
    return tpl.dashboardCards.filter((k) => this.supportedBookingCardKeys.has(k)).length;
  }

  get selectedTemplateMeta() {
    return (
      this.templateTypes.find((t) => t.id === this.selectedTemplateId()) ||
      this.templateTypes[0]
    );
  }

  toggleDashboardCard(cardKey: IRRDashboardCardKey) {
    const tpl = this.currentTemplate;
    if (!tpl) return;
    if (!tpl.dashboardCards) {
      tpl.dashboardCards = [];
    }
    const idx = tpl.dashboardCards.indexOf(cardKey);
    if (idx >= 0) {
      tpl.dashboardCards.splice(idx, 1);
    } else {
      tpl.dashboardCards.push(cardKey);
    }
  }

  isDashboardCardSelected(cardKey: IRRDashboardCardKey): boolean {
    const tpl = this.currentTemplate;
    return Boolean(tpl?.dashboardCards?.includes(cardKey));
  }

  get currentTemplate(): IRRWhatsAppTemplate {
    return (
      this.config.templates[this.selectedTemplateId()] ||
      DEFAULT_RR_WHATSAPP_CONFIG.templates[this.selectedTemplateId()]
    );
  }

  /**
   * Returns whether the Admin global automated rule in Tab 2 is enabled for a template.
   */
  isGlobalRuleEnabled(templateId: IRRWhatsAppTemplateId): boolean {
    const g = this.config?.generalSettings;
    if (!g) return false;
    const ruleMap: Record<IRRWhatsAppTemplateId, boolean> = {
      new_booking: Boolean(g.sendAutomaticNewBooking),
      active_reminder: Boolean(g.sendAutomaticActiveReminder),
      reserve_booking: Boolean(g.sendAutomaticReserveConfirmation),
      reserve_intimation: Boolean(g.sendAutomaticReserveIntimation),
      pending_payment: Boolean(g.sendAutomaticPendingReminders),
      end_booking_invoice: Boolean(g.sendAutomaticEndBookingInvoice),
      booking_updated: Boolean(g.sendAutomaticBookingUpdate),
    };
    return ruleMap[templateId] ?? false;
  }

  /**
   * Templates whose corresponding Admin global rule is enabled (hidden when global rule is off).
   */
  get visibleTemplateTypes() {
    return this.templateTypes.filter((item) => this.isGlobalRuleEnabled(item.id));
  }

  /**
   * Syncs template enabled state to false whenever its Admin global rule is turned off.
   */
  onGlobalToggleChange(templateId: IRRWhatsAppTemplateId, enabled: boolean): void {
    const tpl = this.config?.templates?.[templateId];
    if (!enabled && tpl) {
      tpl.enabled = false;
    }
    this.ensureValidSelectedTemplate();
  }

  private syncDisabledTemplatesWithGlobalRules(): void {
    for (const item of this.templateTypes) {
      if (!this.isGlobalRuleEnabled(item.id) && this.config?.templates?.[item.id]) {
        this.config.templates[item.id].enabled = false;
      }
    }
    this.ensureValidSelectedTemplate();
  }

  private ensureValidSelectedTemplate(): void {
    const visible = this.visibleTemplateTypes;
    if (visible.length > 0 && !visible.some((item) => item.id === this.selectedTemplateId())) {
      this.selectedTemplateId.set(visible[0].id);
    }
  }

  ngOnInit() {
    this.loadConfig();
  }

  async loadConfig() {
    this.isLoading.set(true);
    try {
      const data = await this.rrApi.getWhatsAppConfig();
      if (data) {
        this.config = data;
        this.config.generalSettings = {
          ...DEFAULT_RR_WHATSAPP_CONFIG.generalSettings,
          ...(this.config.generalSettings || {}),
        };
        if (!this.config.templates) {
          this.config.templates = JSON.parse(JSON.stringify(DEFAULT_RR_WHATSAPP_CONFIG.templates));
        }
        for (const key of Object.keys(DEFAULT_RR_WHATSAPP_CONFIG.templates) as IRRWhatsAppTemplateId[]) {
          if (!this.config.templates[key]) {
            this.config.templates[key] = JSON.parse(
              JSON.stringify(DEFAULT_RR_WHATSAPP_CONFIG.templates[key])
            );
          } else if (!this.config.templates[key].dashboardCards) {
            const fallbackCards = DEFAULT_RR_WHATSAPP_CONFIG.templates[key]?.dashboardCards || [];
            this.config.templates[key].dashboardCards = [...fallbackCards];
          }
        }
        this.syncDisabledTemplatesWithGlobalRules();
        this.ensureProviderConfigObjects();
      }
    } catch (err: unknown) {
      toast.error('Could not load WhatsApp settings: ' + ((err as { error?: { message?: string }; message?: string })?.error?.message || ((err as { message?: string })?.message || String(err))));
    } finally {
      this.isLoading.set(false);
    }
  }

  ensureProviderConfigObjects() {
    if (!this.config.metaConfig) {
      this.config.metaConfig = { phoneNumberId: '', accessToken: '', businessAccountId: '' };
    }
    if (!this.config.twilioConfig) {
      this.config.twilioConfig = { accountSid: '', authToken: '', fromNumber: '' };
    }
    if (this.config.customWebhookUrl === undefined) {
      this.config.customWebhookUrl = '';
    }
  }

  getSimulatedPreviewText(): string {
    const raw = this.currentTemplate?.templateText || '';
    if (this.showRawPreview()) {
      return raw;
    }

    const general = this.config.generalSettings;
    const sampleVars: Record<string, string> = {
      customerName: 'Suresh Varma',
      customerPhone: '9876543210',
      bookingId: 'RR-2026-1042',
      vehicleName: 'Swift Dzire',
      vehicleManufacturer: 'Maruti Suzuki',
      vehicleRegNo: 'AP-05-AA-1234',
      pickupDate: '06-12-2026',
      pickupTime: '10:00 AM',
      returnDate: '08-12-2026',
      returnTime: '10:00 AM',
      finalRentalAmount: '5500',
      amountPaid: '3000',
      pendingAmount: '2500',
      invoiceLink: `https://roadready.app${this.rrApi.rrRoute('invoice/sample-24h-token')}`,
      companyName: general?.companyName || 'RoadReady Car Rentals',
      supportPhone: general?.supportPhoneNumber || '+91 98765 43210',
      depotAddress: general?.depotAddress || 'Main Depot, Airport Road',
    };

    return raw.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (match, key) => {
      return sampleVars[key] !== undefined ? sampleVars[key] : match;
    });
  }

  selectTemplate(id: IRRWhatsAppTemplateId) {
    this.selectedTemplateId.set(id);
  }

  insertPlaceholder(placeholder: string) {
    const tpl = this.currentTemplate;
    tpl.templateText = (tpl.templateText || '') + ` {{${placeholder}}}`;
  }

  resetCurrentTemplate() {
    const defaultTpl = DEFAULT_RR_WHATSAPP_CONFIG.templates[this.selectedTemplateId()];
    if (defaultTpl) {
      this.config.templates[this.selectedTemplateId()] = JSON.parse(JSON.stringify(defaultTpl));
      toast.info(`Reset "${defaultTpl.name}" to default template.`);
    }
  }

  async saveConfig() {
    this.isSaving.set(true);
    try {
      const res = await this.rrApi.updateWhatsAppConfig(this.config);
      if (res?.success) {
        toast.success('WhatsApp templates and settings saved successfully!');
        if (res.config) {
          this.config = res.config;
        }
      }
    } catch (err: unknown) {
      toast.error('Failed to save settings: ' + ((err as { error?: { message?: string }; message?: string })?.error?.message || ((err as { message?: string })?.message || String(err))));
    } finally {
      this.isSaving.set(false);
    }
  }

  async sendTestMessage() {
    if (!this.testPhone().trim()) {
      toast.error('Please enter a recipient phone number for the test.');
      return;
    }
    this.isTesting.set(true);
    try {
      const res = await this.rrApi.testWhatsAppMessage(this.testPhone().trim(), this.testMessage().trim());
      if (res.success) {
        toast.success(`Test message dispatched successfully via ${res.provider}!`);
      } else {
        toast.error(`Test message failed: ${res.message}`);
      }
    } catch (err: unknown) {
      toast.error('Error dispatching test message: ' + ((err as { error?: { message?: string }; message?: string })?.error?.message || ((err as { message?: string })?.message || String(err))));
    } finally {
      this.isTesting.set(false);
    }
  }

  async runManualSweep() {
    this.isSweeping.set(true);
    try {
      const res = await this.rrApi.runWhatsAppSchedulerSweep();
      if (res?.success) {
        const { activeRemindersSent, reserve12hSent, reserve4hSent, pendingRemindersSent } = res.stats;
        toast.success(
          `Scheduler sweep complete: Sent ${activeRemindersSent} return reminders, ${reserve12hSent + reserve4hSent} pickup intimations, ${pendingRemindersSent} pending reminders.`
        );
      }
    } catch (err: unknown) {
      toast.error('Error running scheduler sweep: ' + ((err as { error?: { message?: string }; message?: string })?.error?.message || ((err as { message?: string })?.message || String(err))));
    } finally {
      this.isSweeping.set(false);
    }
  }
}
