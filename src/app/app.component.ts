import { Component, inject } from '@angular/core';

import { TranslocoService } from '@jsverse/transloco';

import { registerIcons } from './core/icons';
import { preloadAllLangs } from './core/utils/i18n.util';
import { MaturityNotificationService } from './core/services/maturity-notification.service';
import { ProposalNotificationService } from './core/services/proposal-notification.service';
import { TastingReminderService } from './core/services/tasting-reminder.service';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  styleUrls: ['app.component.scss'],
  standalone: false,
})
export class AppComponent {
  constructor() {
    registerIcons();
    // Toutes les langues : les accords par défaut d'anciennes fiches sont reconnus quelle que soit leur langue.
    preloadAllLangs(inject(TranslocoService));
    inject(MaturityNotificationService).start();
    inject(ProposalNotificationService).start();
    inject(TastingReminderService).start();
  }
}
