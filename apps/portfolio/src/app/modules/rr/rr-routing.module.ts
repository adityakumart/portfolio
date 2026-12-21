import { NgModule, inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { CanActivateFn, Router, RouterModule, Routes } from '@angular/router';
import { RRRole } from '@portfolio/shared-types';
import { toast } from '@spartan-ng/hel/sonner';
import { RRApiService } from './services/rr-api.service';
import { RR_ROUTE_PREFIX, buildRRRoute } from './rr-route.token';
import { RRHomepageComponent } from './components/homepage/homepage.component';
import { RRLoginComponent } from './components/login/rr-login.component';
import { RRDashboardComponent } from './components/dashboard/dashboard.component';

// Child components
import { RRStatsViewComponent } from './components/dashboard/components/stats-view/stats-view.component';
import { RRBookingListComponent } from './components/dashboard/components/booking-list/booking-list.component';
import { RRAdvanceBookingListComponent } from './components/dashboard/components/advance-booking-list/advance-booking-list.component';
import { RRVehicleListComponent } from './components/dashboard/components/vehicle-list/vehicle-list.component';
import { RREmployeeListComponent } from './components/dashboard/components/employee-list/employee-list.component';
import { RRHistoryComponent } from './components/dashboard/components/history/history.component';
import { RRActivityLogsComponent } from './components/dashboard/components/activity-logs/activity-logs.component';
import { RRCustomerListComponent } from './components/dashboard/components/customer-list/customer-list.component';
import { RRAnnouncementsComponent } from './components/dashboard/components/announcements/announcements.component';
import { RRHomeContentAdminComponent } from './components/dashboard/components/home-content/home-content.component';
import { RRFeedbackSubmissionComponent } from './components/dashboard/components/feedback/feedback.component';
import { RRFeedbackAdminComponent } from './components/dashboard/components/feedback-admin/feedback-admin.component';
import { RRWhatsAppTemplatesComponent } from './components/dashboard/components/whatsapp-templates/whatsapp-templates.component';
import { RRPublicInvoiceComponent } from './components/public-invoice/rr-public-invoice.component';

function rrRoleGuard(allowedRoles: RRRole[]): CanActivateFn {
  return () => {
    const platformId = inject(PLATFORM_ID);
    if (!isPlatformBrowser(platformId)) {
      return true;
    }
    const rrApi = inject(RRApiService);
    const router = inject(Router);
    const routePrefix = inject(RR_ROUTE_PREFIX);
    const user = rrApi.currentUser();

    if (!user) {
      return router.createUrlTree([buildRRRoute(routePrefix, 'login')]);
    }

    if (!allowedRoles.includes(user.role)) {
      toast.error('Access Denied', {
        description: 'You do not have permission to access this section.',
      });
      return router.createUrlTree([buildRRRoute(routePrefix, 'dashboard')]);
    }

    return true;
  };
}

export const RR_ROUTES: Routes = [
  {
    path: '',
    component: RRHomepageComponent,
    data: {
      seo: {
        title: 'Royal Rentals | Luxury & Fleet Car Rental Platform',
        description:
          'Explore premium car rentals, fleet management, and seamless vehicle bookings with instant reservation support.',
        keywords: [
          'Royal Rentals',
          'Car Rental',
          'Luxury Car Hire',
          'Vehicle Fleet',
          'Automobile Rental',
        ],
        robots: 'index, follow',
        ogType: 'website',
      },
    },
  },
  {
    path: 'home',
    component: RRHomepageComponent,
    data: {
      seo: {
        title: 'Royal Rentals | Luxury & Fleet Car Rental Platform',
        description:
          'Explore premium car rentals, fleet management, and seamless vehicle bookings with instant reservation support.',
        keywords: [
          'Royal Rentals',
          'Car Rental',
          'Luxury Car Hire',
          'Vehicle Fleet',
          'Automobile Rental',
        ],
        robots: 'index, follow',
        ogType: 'website',
      },
    },
  },
  {
    path: 'login',
    component: RRLoginComponent,
    data: {
      seo: {
        title: 'Royal Rentals Portal Login | Fleet Management',
        description:
          'Sign in to access your Royal Rentals account, manage vehicle bookings, and review rental agreements.',
        keywords: ['Rental Login', 'Royal Rentals Sign In', 'Fleet Portal'],
        robots: 'index, follow',
        ogType: 'website',
      },
    },
  },
  {
    path: 'invoice/:token',
    component: RRPublicInvoiceComponent,
    data: {
      seo: {
        title: 'Digital Tax Invoice | Royal Rentals',
        description: 'View and download official Royal Rentals car rental tax invoice.',
        robots: 'noindex, nofollow',
      },
    },
  },
  {
    path: '',
    component: RRDashboardComponent,
    children: [
      {
        path: 'dashboard',
        component: RRStatsViewComponent,
        data: {
          seo: {
            title: 'Fleet Dashboard | Royal Rentals',
            description: 'Fleet analytics and booking metrics.',
            robots: 'noindex, nofollow',
          },
        },
      },
      {
        path: 'booking',
        redirectTo: 'booking/list',
        pathMatch: 'full',
      },
      {
        path: 'booking/list',
        component: RRBookingListComponent,
        data: {
          seo: {
            title: 'Bookings Management | Royal Rentals',
            description: 'Manage current and upcoming rental reservations.',
            robots: 'noindex, nofollow',
          },
        },
      },
      {
        path: 'booking/advance',
        component: RRAdvanceBookingListComponent,
        data: {
          seo: {
            title: 'Advance Bookings Desk | Royal Rentals',
            description: 'Manage advance vehicle reservations and deposits.',
            robots: 'noindex, nofollow',
          },
        },
      },
      {
        path: 'vehicle/list',
        component: RRVehicleListComponent,
        data: {
          seo: {
            title: 'Vehicle Fleet Management | Royal Rentals',
            description:
              'Manage vehicle inventory, maintenance status, and pricing.',
            robots: 'noindex, nofollow',
          },
        },
      },
      {
        path: 'kyc-verification',
        loadComponent: () =>
          import('../user/components/kyc-verification/kyc-verification.component').then(
            (m) => m.KycVerificationComponent,
          ),
        data: {
          seo: {
            title: 'Customer KYC & License Verification | Royal Rentals',
            description: 'Validate customer Aadhaar and Driving License credentials.',
            robots: 'noindex, nofollow',
          },
        },
      },
      {
        path: 'customer/list',
        component: RRCustomerListComponent,
        data: {
          seo: {
            title: 'Customer Directory | Royal Rentals',
            description: 'Manage registered rental customers and loyalty tiers.',
            robots: 'noindex, nofollow',
          },
        },
      },
      {
        path: 'employee/list',
        component: RREmployeeListComponent,
        canActivate: [rrRoleGuard(['admin', 'manager'])],
        data: {
          seo: {
            title: 'Staff Management | Royal Rentals',
            description: 'Employee roles and rental agent directory.',
            robots: 'noindex, nofollow',
          },
        },
      },
      {
        path: 'history',
        component: RRHistoryComponent,
        data: {
          seo: {
            title: 'Rental History & Invoices | Royal Rentals',
            description:
              'Completed rentals, transaction history, and invoice records.',
            robots: 'noindex, nofollow',
          },
        },
      },
      {
        path: 'activity-logs',
        component: RRActivityLogsComponent,
        canActivate: [rrRoleGuard(['admin', 'manager'])],
        data: {
          seo: {
            title: 'System Activity Logs | Royal Rentals',
            description: 'Audit log of rental system operations.',
            robots: 'noindex, nofollow',
          },
        },
      },
      {
        path: 'announcements',
        component: RRAnnouncementsComponent,
        canActivate: [rrRoleGuard(['admin'])],
        data: {
          seo: {
            title: 'Announcements & Ticker Desk | Royal Rentals',
            description: 'Manage homepage scrolling ticker, customer intimations, and festival offers.',
            robots: 'noindex, nofollow',
          },
        },
      },
      {
        path: 'home-content',
        component: RRHomeContentAdminComponent,
        canActivate: [rrRoleGuard(['admin'])],
        data: {
          seo: {
            title: 'Homepage CMS & Banners | Royal Rentals',
            description: 'Manage dynamic hero banners, services, about story, statistics, and contact desk.',
            robots: 'noindex, nofollow',
          },
        },
      },
      {
        path: 'feedback',
        component: RRFeedbackSubmissionComponent,
        canActivate: [rrRoleGuard(['admin', 'manager'])],
        data: {
          seo: {
            title: 'Feedback Desk | Royal Rentals',
            description: 'Submit feedback, suggestions, and issue reports for Royal Rentals.',
            robots: 'noindex, nofollow',
          },
        },
      },
      {
        path: 'feedback/manage',
        component: RRFeedbackAdminComponent,
        canActivate: [rrRoleGuard(['admin'])],
        data: {
          seo: {
            title: 'Feedback Management Desk | Royal Rentals',
            description: 'Administrative console for reviewing, triaging, and resolving feedback tickets.',
            robots: 'noindex, nofollow',
          },
        },
      },
      {
        path: 'whatsapp-templates',
        component: RRWhatsAppTemplatesComponent,
        canActivate: [rrRoleGuard(['admin'])],
        data: {
          seo: {
            title: 'WhatsApp Notifications & Templates | Royal Rentals',
            description: 'Personalized message templates and automated notification rules.',
            robots: 'noindex, nofollow',
          },
        },
      },
      {
        path: 'reports',
        canActivate: [rrRoleGuard(['admin', 'manager'])],
        loadComponent: () =>
          import(
            './components/dashboard/components/status-reports/status-reports.component'
          ).then((m) => m.RRStatusReportsComponent),
        data: {
          seo: {
            title: 'Status Reports & Analytics | Fleet Management',
            description: 'Download operational status, fleet performance, and financial reports.',
            robots: 'noindex, nofollow',
          },
        },
      },
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
    ],
  },
];

@NgModule({
  imports: [RouterModule.forChild(RR_ROUTES)],
  exports: [RouterModule]
})
export class RRRoutingModule { }
