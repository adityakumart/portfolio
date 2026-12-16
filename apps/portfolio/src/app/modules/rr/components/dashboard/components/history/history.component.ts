import {
  Component,
  OnInit,
  inject,
  signal,
  computed,
  ViewChild,
  TemplateRef,
  DestroyRef,
  HostListener,
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RRApiService } from '../../../../services/rr-api.service';
import { NgIconComponent, provideIcons } from '@ng-icons/core';
import {
  IBooking,
  IVehicle,
  IVehicleAutocompleteItem,
} from '@portfolio/shared-types';
import { HlmTableImports } from '@spartan-ng/hel/table';
import { HlmBadgeImports } from '@spartan-ng/hel/badge';
import { HlmButtonImports } from '@spartan-ng/hel/button';
import { HlmTooltipImports } from '@spartan-ng/hel/tooltip';
import { HlmInputImports } from '@spartan-ng/hel/input';
import { HlmLabelImports } from '@spartan-ng/hel/label';
import { HlmDialogService } from '@spartan-ng/hel/dialog';
import { HlmDropdownMenuImports } from '@spartan-ng/hel/dropdown-menu';
import { HlmDatePickerImports } from '@spartan-ng/hel/date-picker';
import { IndianDatePipe, toISODateString, IndianDateInput } from '../../../../../../shared/pipes/indian-date.pipe';
import {
  lucideHistory,
  lucideInbox,
  lucideFileText,
  lucideReceipt,
  lucideCar,
  lucideUser,
  lucideCalendar,
  lucideFilter,
  lucideRotateCcw,
  lucideX,
  lucideInfo,
  lucideLoader2,
  lucideSearch,
  lucideCheck,
  lucideChevronDown,
  lucidePhoneCall,
  lucideShieldCheck,
  lucideAlertCircle,
  lucideEye,
  lucideDownload,
  lucideMessageSquare,
} from '@ng-icons/lucide';
import { toast } from '@spartan-ng/hel/sonner';
import { RRInvoicePdfService } from '../../../../services/rr-invoice-pdf.service';
import { AadharMaskPipe, RRWhatsAppPreviewDialogComponent } from '../../../../shared';

@Component({
  selector: 'app-rr-history',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    NgIconComponent,
    HlmTableImports,
    HlmBadgeImports,
    HlmButtonImports,
    HlmTooltipImports,
    HlmDropdownMenuImports,
    HlmInputImports,
    HlmLabelImports,
    HlmDatePickerImports,
    IndianDatePipe,
    AadharMaskPipe,
  ],
  providers: [
    provideIcons({
      lucideHistory,
      lucideInbox,
      lucideFileText,
      lucideReceipt,
      lucideCar,
      lucideUser,
      lucideCalendar,
      lucideFilter,
      lucideRotateCcw,
      lucideX,
      lucideInfo,
      lucideLoader2,
      lucideSearch,
      lucideCheck,
      lucideChevronDown,
      lucidePhoneCall,
      lucideShieldCheck,
      lucideAlertCircle,
      lucideEye,
      lucideDownload,
      lucideMessageSquare,
    }),
  ],
  templateUrl: './history.component.html',
  styleUrl: './history.component.scss',
})
export class RRHistoryComponent implements OnInit {
  protected readonly Number = Number;
  protected readonly Math = Math;

  private rrApi = inject(RRApiService);
  private invoicePdf = inject(RRInvoicePdfService);
  private dialog = inject(HlmDialogService);
  private destroyRef = inject(DestroyRef);

  @ViewChild('breakdownDialog') breakdownDialog!: TemplateRef<unknown>;

  // User role context
  isAdmin = this.rrApi.isAdmin;
  isManagerOrAdmin = this.rrApi.isManagerOrAdmin;
  currentUser = this.rrApi.currentUser;

  // Data signals from API
  bookings = signal<IBooking[]>([]);
  vehicles = signal<IVehicleAutocompleteItem[]>([]);

  // Loading signals
  isLoading = signal<boolean>(false);
  isVehiclesLoading = signal<boolean>(false);

  // Filter signals
  vehicleFilter = signal<string>('');
  fromDateFilter = signal<IndianDateInput>(null);
  toDateFilter = signal<IndianDateInput>(null);
  customerFilter = signal<string>('');

  // Autocomplete dropdown visibility
  isVehicleDropdownOpen = signal<boolean>(false);

  // Pagination signals (from API)
  currentPage = signal<number>(0);
  pageSize = signal<number>(10);
  totalRecords = signal<number>(0);
  totalPages = signal<number>(1);

  // Selected booking for breakdown popup
  selectedBooking = signal<IBooking | null>(null);

  // Computed signals ensuring full template compatibility
  filteredHistoryBookings = computed(() => this.bookings());
  historyBookings = computed(() => this.bookings());
  pagedHistoryBookings = computed(() => this.bookings());

  // Filter autocomplete vehicles by vehicleName, vehicleRegNo, or vehicleManufacturer
  vehicleOptions = computed(() => {
    const list = this.vehicles();
    const query = this.vehicleFilter().trim().toLowerCase();
    if (!query) return list;
    return list.filter(
      (v) =>
        v.name?.toLowerCase().includes(query) ||
        v.regNo?.toLowerCase().includes(query) ||
        v.manufacturer?.toLowerCase().includes(query),
    );
  });

  hasActiveFilters = computed(
    () =>
      !!this.vehicleFilter().trim() ||
      !!this.fromDateFilter() ||
      !!this.toDateFilter() ||
      !!this.customerFilter().trim(),
  );

  today = new Date();

  dateError = computed(() => {
    const from = this.fromDateFilter();
    const to = this.toDateFilter();
    const fromIso = toISODateString(from);
    const toIso = toISODateString(to);
    const todayIso = toISODateString(this.today);

    if (fromIso && toIso && fromIso > toIso) {
      return 'From date cannot be after To date.';
    }
    if (fromIso && fromIso > todayIso) {
      return 'From date cannot be in the future.';
    }
    if (toIso && toIso > todayIso) {
      return 'To date cannot be in the future.';
    }
    return null;
  });

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent) {
    const target = event.target as HTMLElement;
    if (!target.closest('.vehicle-autocomplete-container')) {
      this.isVehicleDropdownOpen.set(false);
    }
  }

  ngOnInit() {
    // Initial loads from API
    this.loadVehiclesFromApi();
    this.fetchHistoryFromApi();
  }

  // --- API Methods ---

  async loadVehiclesFromApi(search = '') {
    this.isVehiclesLoading.set(true);
    try {
      const data = await this.rrApi.getBookingVehiclesAutocomplete({
        search: search.trim(),
        limit: 100,
      });
      this.vehicles.set(data || []);
    } catch (e) {
      console.error('Error loading booking vehicles for autocomplete from API:', e);
    } finally {
      this.isVehiclesLoading.set(false);
    }
  }

  async fetchHistoryFromApi() {
    this.isLoading.set(true);
    try {
      const fromIso = toISODateString(this.fromDateFilter());
      const toIso = toISODateString(this.toDateFilter());

      const res = await this.rrApi.getBookingsPaginated({
        status: 'completed,cancelled,reserved',
        vehicle: this.vehicleFilter().trim(),
        customer: this.customerFilter().trim(),
        from: fromIso || undefined,
        to: toIso || undefined,
        page: this.currentPage() + 1,
        limit: this.pageSize(),
        includeDeleted: true,
      });
      const list = Array.isArray(res) ? res : (res?.bookings || []);
      const total = Array.isArray(res) ? res.length : (res?.total ?? list.length);
      const totalPages = Array.isArray(res)
        ? Math.ceil(res.length / this.pageSize()) || 1
        : (res?.totalPages ?? 1);

      this.bookings.set(list);
      this.totalRecords.set(total);
      this.totalPages.set(totalPages);
    } catch (e) {
      console.error('Error fetching history bookings from API:', e);
    } finally {
      this.isLoading.set(false);
    }
  }

  // --- Autocomplete & Filter Event Handlers ---

  openVehicleDropdown() {
    this.isVehicleDropdownOpen.set(true);
    if (this.vehicles().length === 0) {
      this.loadVehiclesFromApi();
    }
  }

  selectVehicle(v: IVehicleAutocompleteItem) {
    // Filter value can be vehicleName, vehicleRegNo, or vehicleManufacturer
    // Setting the plate number or model name matches the vehicle in API
    this.vehicleFilter.set(v.regNo);
    this.isVehicleDropdownOpen.set(false);
    this.applyFilters();
  }

  onVehicleInput(value: string) {
    this.vehicleFilter.set(value);
    this.isVehicleDropdownOpen.set(true);
  }

  clearVehicleFilter() {
    this.vehicleFilter.set('');
    this.isVehicleDropdownOpen.set(false);
    this.applyFilters();
  }

  onFromDateChange(value: IndianDateInput) {
    this.fromDateFilter.set(value);
    if (!this.dateError()) {
      this.applyFilters();
    }
  }

  onToDateChange(value: IndianDateInput) {
    this.toDateFilter.set(value);
    if (!this.dateError()) {
      this.applyFilters();
    }
  }

  clearFromDate() {
    this.fromDateFilter.set(null);
    if (!this.dateError()) {
      this.applyFilters();
    }
  }

  clearToDate() {
    this.toDateFilter.set(null);
    if (!this.dateError()) {
      this.applyFilters();
    }
  }

  onCustomerInput(value: string) {
    this.customerFilter.set(value);
  }

  clearCustomerFilter() {
    this.customerFilter.set('');
    this.applyFilters();
  }

  // Explicit Search Trigger
  applyFilters() {
    if (this.dateError()) {
      toast.error(this.dateError()!);
      return;
    }
    this.isVehicleDropdownOpen.set(false);
    this.currentPage.set(0);
    this.fetchHistoryFromApi();
  }

  resetFilters() {
    this.vehicleFilter.set('');
    this.fromDateFilter.set(null);
    this.toDateFilter.set(null);
    this.customerFilter.set('');
    this.currentPage.set(0);
    this.isVehicleDropdownOpen.set(false);
    this.fetchHistoryFromApi();
  }

  // --- Pagination Controls ---

  nextPage() {
    if (this.currentPage() < this.totalPages() - 1) {
      this.currentPage.update((p) => p + 1);
      this.fetchHistoryFromApi();
    }
  }

  prevPage() {
    if (this.currentPage() > 0) {
      this.currentPage.update((p) => p - 1);
      this.fetchHistoryFromApi();
    }
  }

  onPageSizeChange(newSize: number) {
    this.pageSize.set(Number(newSize));
    this.currentPage.set(0);
    this.fetchHistoryFromApi();
  }

  // --- Breakdown Popup & Invoice Actions ---

  openBreakdownModal(b: IBooking) {
    this.selectedBooking.set(b);
    this.dialog.open(this.breakdownDialog, {
      contentClass:
        'max-w-2xl w-full p-6 max-h-[90vh] flex flex-col overflow-hidden',
    });
  }

  closeBreakdownModal() {
    this.dialog.closeAll();
    this.selectedBooking.set(null);
  }

  getDistanceDriven(b: IBooking): number {
    const end = Number(b.vehicleOdometerEnd) || 0;
    const start = Number(b.vehicleOdometerStart) || 0;
    return end >= start ? end - start : 0;
  }

  viewAgreement(b: IBooking) {
    this.invoicePdf.viewAgreementPdf(b);
  }

  downloadAgreement(b: IBooking) {
    this.viewAgreement(b);
  }

  viewInvoice(b: IBooking) {
    this.invoicePdf.viewInvoicePdf(b);
  }

  downloadInvoice(b: IBooking) {
    this.viewInvoice(b);
  }

  exportBookingPdf(b: IBooking) {
    this.viewAgreement(b);
  }

  exportInvoicePdf(b: IBooking) {
    this.viewInvoice(b);
  }

  sendInvoiceWhatsApp(b: IBooking) {
    this.dialog.open(RRWhatsAppPreviewDialogComponent, {
      context: {
        booking: b,
        templateType: 'end_booking_invoice',
      },
      contentClass: 'max-w-xl w-full p-0 border-0 bg-transparent shadow-none',
    });
  }
}
