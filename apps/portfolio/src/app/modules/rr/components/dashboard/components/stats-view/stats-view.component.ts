import { Component, OnInit, OnDestroy, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RRApiService } from '../../../../services/rr-api.service';
import { HlmCardImports } from '@spartan-ng/hel/card';
import { HlmTooltipImports } from '@spartan-ng/hel/tooltip';
import { HlmButtonImports } from '@spartan-ng/hel/button';

import { HlmBadgeImports } from '@spartan-ng/hel/badge';
import { HlmDropdownMenuImports } from '@spartan-ng/hel/dropdown-menu';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import {
  lucideCheckCircle,
  lucideKey,
  lucideWrench,
  lucideAlertTriangle,
  lucideUsers,
  lucideFuel,
  lucideGauge,
  lucideSearchX,
  lucideCar,
  lucideCalendarCheck,
  lucideX,
  lucideChevronDown,
  lucideChevronUp,
  lucideEye,
  lucidePhone,
  lucideReceipt,
  lucideUser,
  lucideAlertCircle,
  lucideCheck,
  lucideFileText,
  lucidePencil,
  lucideCalendarX,
  lucideActivity,
  lucideClock,
  lucidePhoneCall,
  lucideExternalLink,
  lucideMoreVertical,
  lucideDownload,
  lucideCalendarClock,
  lucideCalendar,
  lucideBellRing,
  lucideMessageSquare,
} from '@ng-icons/lucide';
import { Router, RouterLink } from '@angular/router';
import { HlmDialogService } from '@spartan-ng/hel/dialog';
import { toast } from '@spartan-ng/hel/sonner';
import { IVehicle, IBooking, IRRDashboardStats, ILog, IRRWhatsAppTemplateId, IRRWhatsAppConfig, IRRDashboardCardKey, IVehiclePricing } from '@portfolio/shared-types';
import { RRInvoicePdfService } from '../../../../services/rr-invoice-pdf.service';
import {
  RRVehicleCardComponent,
  RRNewBookingDialogComponent,
  RRModifyBookingDialogComponent,
  RREndBookingDialogComponent,
  RRReserveBookingDialogComponent,
  RRWhatsAppPreviewDialogComponent,
  RRUpdateVehicleAvailabilityDialogComponent,
  IRRCardWhatsAppAction,
  resolveCardWhatsAppActions,
} from '../../../../shared';
import { IndianDatePipe } from '../../../../../../shared/pipes/indian-date.pipe';

export type StatCategory =
  | 'fleet'
  | 'available'
  | 'contract'
  | 'bookings'
  | 'maintenance'
  | 'payments'
  | 'reserved';
export type SeatingFilter = 'all' | '5' | '7';

@Component({
  selector: 'app-rr-stats-view',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    HlmCardImports,
    HlmTooltipImports,
    HlmButtonImports,
    HlmBadgeImports,
    HlmDropdownMenuImports,
    NgIconComponent,
    RRVehicleCardComponent,
    IndianDatePipe,
  ],
  providers: [
    provideIcons({
      lucideCheckCircle,
      lucideKey,
      lucideWrench,
      lucideAlertTriangle,
      lucideUsers,
      lucideFuel,
      lucideGauge,
      lucideSearchX,
      lucideCar,
      lucideCalendarCheck,
      lucideX,
      lucideChevronDown,
      lucideChevronUp,
      lucideEye,
      lucidePhone,
      lucideReceipt,
      lucideUser,
      lucideAlertCircle,
      lucideCheck,
      lucideFileText,
      lucidePencil,
      lucideCalendarX,
      lucideActivity,
      lucideClock,
      lucidePhoneCall,
      lucideExternalLink,
      lucideMoreVertical,
      lucideDownload,
      lucideCalendarClock,
      lucideCalendar,
      lucideBellRing,
      lucideMessageSquare,
    }),
  ],
  templateUrl: './stats-view.component.html',
  styleUrl: './stats-view.component.scss',
})
export class RRStatsViewComponent implements OnInit, OnDestroy {
  private rrApi = inject(RRApiService);
  private router = inject(Router);

  vehicles = signal<IVehicle[]>([]);
  bookings = signal<IBooking[]>([]);
  recentLogs = signal<ILog[]>([]);
  whatsappConfig = signal<IRRWhatsAppConfig | null>(null);
  isAdmin = computed(() => this.rrApi.currentUser()?.role === 'admin');
  isManagerOrAdmin = computed(() => this.rrApi.isManagerOrAdmin());

  rrRoute(subPath = ''): string {
    return this.rrApi.rrRoute(subPath);
  }

  currentTime = signal<Date>(new Date());
  private timeTickerInterval: ReturnType<typeof setInterval> | null = null;

  stats = signal<IRRDashboardStats>({
    totalFleet: 0,
    available: 0,
    contract: 0,
    activeBookings: 0,
    maintenance: 0,
    pendingPayments: 0,
    reserved: 0,
  });

  // Active accordion section
  activeCategory = signal<StatCategory | null>(null);

  // Seating filter for the expanded accordion: 'all', '5', or '7'
  selectedSeating = signal<SeatingFilter>('all');

  ngOnInit() {
    this.loadVehicles();
    this.loadBookings();
    this.loadStats();
    this.loadRecentLogs();
    this.loadWhatsAppConfig();
    this.timeTickerInterval = setInterval(() => {
      this.currentTime.set(new Date());
    }, 10000);
  }

  async loadWhatsAppConfig() {
    try {
      const cfg = await this.rrApi.getWhatsAppConfig();
      if (cfg) {
        this.whatsappConfig.set(cfg);
      }
    } catch {
      // Fallback to default card actions if config endpoint is unavailable
    }
  }

  getCardWhatsAppActions(
    cardKey: IRRDashboardCardKey,
    fallback: IRRWhatsAppTemplateId[],
  ): IRRCardWhatsAppAction[] {
    return resolveCardWhatsAppActions(this.whatsappConfig(), cardKey, fallback);
  }

  ngOnDestroy() {
    if (this.timeTickerInterval) {
      clearInterval(this.timeTickerInterval);
      this.timeTickerInterval = null;
    }
  }

  getRentalTimeRemaining(returnDateTime: string): {
    text: string;
    isExceeded: boolean;
    label: string;
  } {
    if (!returnDateTime) {
      return { text: 'N/A', isExceeded: false, label: 'Time Left' };
    }

    const returnTime = new Date(returnDateTime).getTime();
    if (isNaN(returnTime)) {
      return { text: 'Invalid date', isExceeded: false, label: 'Time Left' };
    }

    const now = this.currentTime().getTime();
    const diffMs = returnTime - now;
    const isExceeded = diffMs < 0;
    const absDiffMinutes = Math.floor(Math.abs(diffMs) / (1000 * 60));

    const days = Math.floor(absDiffMinutes / (24 * 60));
    const hours = Math.floor((absDiffMinutes % (24 * 60)) / 60);
    const minutes = absDiffMinutes % 60;

    const timeParts: string[] = [];
    if (days > 0) {
      timeParts.push(`${days}day${days > 1 ? 's' : ''}`);
    }
    if (hours > 0 || days > 0) {
      timeParts.push(`${hours} hrs`);
    }
    timeParts.push(`${minutes} mins`);

    const formattedTime = timeParts.join(' ');

    return {
      text: formattedTime,
      isExceeded,
      label: isExceeded ? 'Exceeded by' : 'Time Left',
    };
  }

  async loadRecentLogs() {
    try {
      if (this.isManagerOrAdmin()) {
        const res = await this.rrApi.getLogs({ page: 1, limit: 5 });
        const list = Array.isArray(res) ? res : (res?.logs || []);
        this.recentLogs.set(list);
      }
    } catch (e) {
      console.warn('Could not load recent activity logs:', e);
    }
  }

  getActionBadge(action: string): { label: string; class: string } {
    const act = (action || '').toLowerCase();
    if (act.includes('logged in')) {
      return { label: 'LOGIN', class: 'bg-blue-500/15 text-blue-700 dark:text-blue-400 border-blue-500/30' };
    }
    if (act.includes('logged out')) {
      return { label: 'LOGOUT', class: 'bg-slate-500/15 text-slate-700 dark:text-slate-400 border-slate-500/30' };
    }
    if (act.includes('started booking')) {
      return { label: 'BOOKING START', class: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30' };
    }
    if (act.includes('modified booking')) {
      return { label: 'BOOKING MODIFY', class: 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30' };
    }
    if (act.includes('ended booking')) {
      return { label: 'BOOKING END', class: 'bg-purple-500/15 text-purple-700 dark:text-purple-400 border-purple-500/30' };
    }
    if (act.includes('cancelled booking')) {
      return { label: 'BOOKING CANCEL', class: 'bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30' };
    }
    if (act.includes('intimation')) {
      return { label: 'INTIMATION', class: 'bg-orange-500/15 text-orange-700 dark:text-orange-400 border-orange-500/30' };
    }
    if (act.includes('vehicle')) {
      return { label: 'VEHICLE', class: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-400 border-cyan-500/30' };
    }
    if (act.includes('employee')) {
      return { label: 'STAFF', class: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-400 border-indigo-500/30' };
    }
    return { label: 'AUDIT', class: 'bg-muted text-muted-foreground border-border' };
  }

  async loadVehicles() {
    try {
      const data = await this.rrApi.getVehicles();
      this.vehicles.set(data);
    } catch (e) {
      console.error('Error loading vehicles in stats view:', e);
    }
  }

  async loadBookings() {
    try {
      const data = await this.rrApi.getBookings();
      this.bookings.set(data);
    } catch (e) {
      console.error('Error loading bookings in stats view:', e);
    }
  }

  async loadStats() {
    try {
      const data = await this.rrApi.getDashboardStats();
      this.stats.set(data);
    } catch (e) {
      console.error('Error loading stats in stats view:', e);
    }
  }

  getVehicleCount(status: string): number {
    if (status === 'contract') {
      return this.vehicles().filter(
        (v) => v.status === 'contract' || v.status === 'in_contract',
      ).length;
    }
    return this.vehicles().filter((v) => v.status === status).length;
  }

  getVehicleImage(v?: IVehicle | null): string {
    if (v && v.images && v.images.length > 0) {
      return v.images[0];
    }
    return 'https://via.placeholder.com/150';
  }

  getBookingVehicle(b: IBooking): IVehicle | undefined {
    return this.vehicles().find((item) => item.regNo === b.vehicleRegNo);
  }

  getBookingVehicleImage(b: IBooking): string {
    const v = this.getBookingVehicle(b);
    if (v && v.images && v.images.length > 0) {
      return v.images[0];
    }
    return 'https://via.placeholder.com/150';
  }

  async toggleCategory(category: StatCategory) {
    if (this.activeCategory() === category) {
      this.activeCategory.set(null);
      return;
    }
    this.selectedSeating.set('all');
    await Promise.all([
      this.loadVehicles(),
      this.loadBookings(),
      this.loadStats(),
    ]);
    this.activeCategory.set(category);
  }

  closeAccordion() {
    this.activeCategory.set(null);
  }

  setSeatingFilter(filter: SeatingFilter) {
    this.selectedSeating.set(filter);
  }

  get activeCategoryTitle(): string {
    switch (this.activeCategory()) {
      case 'fleet':
        return 'Total Fleet Inventory';
      case 'available':
        return 'Available Fleet';
      case 'contract':
        return 'In-Contract Fleet';
      case 'bookings':
        return 'Active Customer Bookings';
      case 'maintenance':
        return 'Fleet In Service & Maintenance';
      case 'payments':
        return 'Bookings with Pending Balances';
      case 'reserved':
        return 'Reserved Fleet';
      default:
        return '';
    }
  }

  get activeCategoryDescription(): string {
    switch (this.activeCategory()) {
      case 'fleet':
        return 'Complete directory of all registered vehicles in RoadReady Rentals';
      case 'available':
        return 'Vehicles ready and available for immediate customer rental and dispatch';
      case 'contract':
        return 'Vehicles committed to corporate accounts and long-term contract agreements';
      case 'bookings':
        return 'Active customer journeys currently on the road';
      case 'maintenance':
        return 'Vehicles currently undergoing routine servicing, inspection, or repair';
      case 'payments':
        return 'Active rentals with outstanding balance dues and pending settlements';
      case 'reserved':
        return 'Fleet vehicles reserved in advance with confirmed advance deposits';
      default:
        return '';
    }
  }

  get activeCategoryCount(): number {
    switch (this.activeCategory()) {
      case 'fleet':
        return this.vehicles().length;
      case 'available':
        return this.getVehicleCount('available');
      case 'contract':
        return this.getVehicleCount('contract');
      case 'bookings':
        return this.bookings().filter((b) => b.status === 'active').length;
      case 'maintenance':
        return this.getVehicleCount('maintenance');
      case 'payments':
        return this.bookings().filter(
          (b) => b.status === 'active' && Number(b.pendingAmount) > 0,
        ).length;
      case 'reserved':
        return this.reservedBookingsList.length;
      default:
        return 0;
    }
  }

  get isVehicleCategory(): boolean {
    const cat = this.activeCategory();
    return (
      cat === 'fleet' ||
      cat === 'available' ||
      cat === 'contract' ||
      cat === 'maintenance'
    );
  }

  get isReservedCategory(): boolean {
    return this.activeCategory() === 'reserved';
  }

  get isBookingCategory(): boolean {
    const cat = this.activeCategory();
    return cat === 'bookings' || cat === 'payments';
  }

  get activeVehicles(): IVehicle[] {
    const cat = this.activeCategory();
    if (cat === 'fleet') {
      return this.vehicles();
    }
    if (cat === 'available') {
      return this.vehicles().filter((v) => v.status === 'available');
    }
    if (cat === 'contract') {
      return this.vehicles().filter(
        (v) => v.status === 'contract' || v.status === 'in_contract',
      );
    }
    if (cat === 'maintenance') {
      return this.vehicles().filter((v) => v.status === 'maintenance');
    }
    return [];
  }

  get activeVehicles5Seater(): IVehicle[] {
    return this.activeVehicles.filter((v) => (v.seating || '5') === '5');
  }

  get activeVehicles7Seater(): IVehicle[] {
    return this.activeVehicles.filter((v) => v.seating === '7');
  }

  get activeBookingsList(): IBooking[] {
    if (this.activeCategory() === 'bookings') {
      return this.bookings().filter((b) => b.status === 'active');
    }
    if (this.activeCategory() === 'payments') {
      return this.bookings().filter(
        (b) => b.status === 'active' && Number(b.pendingAmount) > 0,
      );
    }
    return [];
  }

  get activeBookings5Seater(): IBooking[] {
    return this.activeBookingsList.filter((b) => {
      const v = this.getBookingVehicle(b);
      return (v?.seating || '5') === '5';
    });
  }

  get activeBookings7Seater(): IBooking[] {
    return this.activeBookingsList.filter((b) => {
      const v = this.getBookingVehicle(b);
      return v?.seating === '7';
    });
  }

  get reservedBookingsList(): { vehicle: IVehicle; reservation: IBooking }[] {
    const reserved = this.bookings().filter((b) => b.status === 'reserved' && !b.isDeleted);
    return reserved.map((resv) => {
      const v = this.vehicles().find((veh) => veh.regNo === resv.vehicleRegNo) || ({
        regNo: resv.vehicleRegNo,
        name: resv.vehicleName,
        manufacturer: resv.vehicleManufacturer,
        model: resv.vehicleModel,
        seating: '5',
        type: 'Sedan',
        fuelType: 'Petrol',
        odometer: resv.vehicleOdometerStart || '0',
        pricing: {} as IVehiclePricing,
        extraKmPrice: resv.extraKmPrice,
        extraHourPrice: resv.extraHourPrice,
        allowBooking: true,
        status: 'reserved',
        images: [],
        createdAt: resv.createdAt,
      } as unknown as IVehicle);
      return { vehicle: v, reservation: resv };
    });
  }

  get reservedVehicles5Seater(): { vehicle: IVehicle; reservation: IBooking }[] {
    return this.reservedBookingsList.filter(
      (item) => (item.vehicle.seating || '5') === '5'
    );
  }

  get reservedVehicles7Seater(): { vehicle: IVehicle; reservation: IBooking }[] {
    return this.reservedBookingsList.filter(
      (item) => (item.vehicle.seating || '5') === '7'
    );
  }

  get currentCategoryTotalCount(): number {
    return this.activeCategoryCount;
  }

  get currentCategory5SeaterCount(): number {
    if (this.isVehicleCategory) {
      return this.activeVehicles5Seater.length;
    }
    if (this.isBookingCategory) {
      return this.activeBookings5Seater.length;
    }
    if (this.isReservedCategory) {
      return this.reservedVehicles5Seater.length;
    }
    return 0;
  }

  get currentCategory7SeaterCount(): number {
    if (this.isVehicleCategory) {
      return this.activeVehicles7Seater.length;
    }
    if (this.isBookingCategory) {
      return this.activeBookings7Seater.length;
    }
    if (this.isReservedCategory) {
      return this.reservedVehicles7Seater.length;
    }
    return 0;
  }

  private dialog = inject(HlmDialogService);
  private invoicePdf = inject(RRInvoicePdfService);

  reserveVehicle(vehicle: IVehicle, event?: Event) {
    if (event && typeof event.stopPropagation === 'function') {
      event.stopPropagation();
    }
    const ref = this.dialog.open(RRReserveBookingDialogComponent, {
      context: {
        vehicleRegNo: vehicle.regNo,
        vehicles: this.vehicles(),
        isEditMode: false,
      },
      contentClass:
        'max-w-4xl w-full p-6 max-h-[90vh] flex flex-col overflow-hidden',
    });

    ref.closed$.subscribe((result) => {
      if (result) {
        this.loadVehicles();
        this.loadBookings();
        this.loadStats();
      }
    });
  }

  openUpdateAvailabilityModal(vehicle: IVehicle, event?: Event) {
    if (event && typeof event.stopPropagation === 'function') {
      event.stopPropagation();
    }
    if (!this.isManagerOrAdmin()) {
      toast.error('Only Managers and Administrators can update vehicle availability dates.');
      return;
    }
    const status = vehicle?.status;
    if (status !== 'maintenance' && status !== 'contract' && status !== 'in_contract') {
      return;
    }
    const ref = this.dialog.open(RRUpdateVehicleAvailabilityDialogComponent, {
      context: {
        vehicle,
      },
      contentClass:
        'max-w-lg w-full p-0 border-0 bg-transparent shadow-none',
    });

    ref.closed$.subscribe((updated) => {
      if (updated) {
        this.loadVehicles();
        this.loadStats();
      }
    });
  }

  bookVehicleFromReservation(resv: IBooking, event?: Event) {
    if (event && typeof event.stopPropagation === 'function') {
      event.stopPropagation();
    }
    const ref = this.dialog.open(RRNewBookingDialogComponent, {
      context: {
        vehicleRegNo: resv.vehicleRegNo,
        vehicles: this.vehicles(),
        reservation: resv,
      },
      contentClass:
        'max-w-4xl w-full p-6 max-h-[90vh] flex flex-col overflow-hidden',
    });

    ref.closed$.subscribe((result) => {
      if (result) {
        this.loadVehicles();
        this.loadBookings();
        this.loadStats();
      }
    });
  }

  openWhatsAppModal(
    booking: IBooking,
    templateType: IRRWhatsAppTemplateId = 'active_reminder',
    event?: Event
  ) {
    if (event && typeof event.stopPropagation === 'function') {
      event.stopPropagation();
    }
    const ref = this.dialog.open(RRWhatsAppPreviewDialogComponent, {
      context: {
        booking,
        templateType,
      },
      contentClass: 'max-w-xl w-full p-0 border-0 bg-transparent shadow-none',
    });

    ref.closed$.subscribe((result) => {
      if (result) {
        this.loadBookings();
        this.loadStats();
      }
    });
  }

  modifyReservation(resv: IBooking, event?: Event) {
    if (event && typeof event.stopPropagation === 'function') {
      event.stopPropagation();
    }
    const ref = this.dialog.open(RRReserveBookingDialogComponent, {
      context: {
        reservation: resv,
        vehicles: this.vehicles(),
        isEditMode: true,
      },
      contentClass:
        'max-w-4xl w-full p-6 max-h-[90vh] flex flex-col overflow-hidden',
    });

    ref.closed$.subscribe((result) => {
      if (result) {
        this.loadVehicles();
        this.loadBookings();
        this.loadStats();
      }
    });
  }

  bookVehicle(vehicle: IVehicle, event?: Event) {
    if (event && typeof event.stopPropagation === 'function') {
      event.stopPropagation();
    }
    const ref = this.dialog.open(RRNewBookingDialogComponent, {
      context: {
        vehicleRegNo: vehicle.regNo,
        vehicles: this.vehicles(),
      },
      contentClass:
        'max-w-4xl w-full p-6 max-h-[90vh] flex flex-col overflow-hidden',
    });

    ref.closed$.subscribe((created) => {
      if (created) {
        this.loadVehicles();
        this.loadBookings();
        this.loadStats();
      }
    });
  }

  modifyBooking(b: IBooking, event?: Event) {
    event?.stopPropagation();
    const ref = this.dialog.open(RRModifyBookingDialogComponent, {
      context: {
        booking: b,
        vehicles: this.vehicles(),
      },
      contentClass:
        'max-w-3xl w-full p-6 max-h-[90vh] flex flex-col overflow-hidden',
    });

    ref.closed$.subscribe((updated) => {
      if (updated) {
        this.loadVehicles();
        this.loadBookings();
        this.loadStats();
      }
    });
  }

  viewAgreement(b: IBooking, event?: Event) {
    event?.stopPropagation();
    this.invoicePdf.viewAgreementPdf(b);
  }

  downloadAgreement(b: IBooking, event?: Event) {
    this.viewAgreement(b, event);
  }

  printAgreement(b: IBooking, event?: Event) {
    this.viewAgreement(b, event);
  }

  endBooking(b: IBooking, event?: Event) {
    event?.stopPropagation();
    const ref = this.dialog.open(RREndBookingDialogComponent, {
      context: {
        booking: b,
        vehicles: this.vehicles(),
      },
      contentClass:
        'max-w-3xl w-full p-6 max-h-[90vh] flex flex-col overflow-hidden',
    });

    ref.closed$.subscribe((result) => {
      if (result) {
        this.loadVehicles();
        this.loadBookings();
        this.loadStats();
      }
    });
  }

  viewBooking(b: IBooking, event?: Event) {
    this.modifyBooking(b, event);
  }
}
