import { Component, OnInit, inject } from '@angular/core';
import { RouterModule } from '@angular/router';
import { HlmToaster } from '@spartan-ng/hel/sonner';
import { SeoService } from '../../../portfolio/src/app/shared/services/seo.service';

@Component({
  imports: [RouterModule, HlmToaster],
  selector: 'app-root',
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App implements OnInit {
  private seoService = inject(SeoService);
  protected title = 'portfolio-rr';

  ngOnInit(): void {
    this.seoService.initRouteListener();
  }
}
