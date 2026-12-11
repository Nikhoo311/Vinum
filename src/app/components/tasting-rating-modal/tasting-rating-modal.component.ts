import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, inject } from '@angular/core';
import { IonicModule } from '@ionic/angular';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';

import { Tasting } from '../../core/models/tasting.model';
import { TastingReminderService } from '../../core/services/tasting-reminder.service';
import { TastingService } from '../../core/services/tasting.service';
import { ToastService } from '../../core/services/toast.service';
import { WINE_TYPE_CONFIG } from '../../core/types/WineType';
import { ratingKeySuffix } from '../../core/utils/wine.util';
import { CustomModalComponent } from '../custom-modal/custom-modal.component';

/**
 * Notation d'une bouteille déjà ouverte (rappel du lendemain, carte « À noter » du Dashboard).
 * Mêmes étoiles que la notation de la fiche vin ; fonctionne même si le vin a quitté la cave.
 */
@Component({
  selector: 'app-tasting-rating-modal',
  standalone: true,
  templateUrl: './tasting-rating-modal.component.html',
  styleUrls: ['./tasting-rating-modal.component.scss'],
  imports: [IonicModule, TranslocoModule, CustomModalComponent],
})
export class TastingRatingModalComponent implements OnChanges {
  @Input() tasting: Tasting | null = null;
  @Input() isOpen = false;
  @Output() isOpenChange = new EventEmitter<boolean>();

  private readonly tastingService = inject(TastingService);
  private readonly tastingReminders = inject(TastingReminderService);
  private readonly toastService = inject(ToastService);
  private readonly transloco = inject(TranslocoService);

  readonly WINE_TYPE_CONFIG = WINE_TYPE_CONFIG;
  readonly ratingValues = [1, 2, 3, 4, 5];

  selectedRating: number | null = null;
  isSaving = false;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['tasting'] || (changes['isOpen'] && this.isOpen)) this.selectedRating = null;
  }

  get ratingLabelKey(): string {
    return `WINE_SHEET_MODAL.RATING_MODAL.LABEL_${ratingKeySuffix(this.selectedRating ?? 0)}`;
  }

  /** Un appui sur la moitié gauche d'une étoile donne une demi-note ; réappuyer retire la sélection. */
  selectRating(star: number, event: MouseEvent): void {
    const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const rating = event.detail === 0 || event.clientX - bounds.left > bounds.width / 2 ? star : star - 0.5;
    this.selectedRating = this.selectedRating === rating ? null : rating;
  }

  ratingIcon(star: number): 'star' | 'star-half' | 'star-outline' {
    if (this.selectedRating === null || this.selectedRating < star - 0.5) return 'star-outline';
    if (this.selectedRating === star - 0.5) return 'star-half';
    return 'star';
  }

  close(): void {
    this.isOpen = false;
    this.isOpenChange.emit(false);
  }

  /**
   * « Plus tard » : la carte « À noter » disparaît, la notification affichée aussi, et un rappel
   * est programmé sur le téléphone (ce soir ou demain à 20 h).
   */
  async later(): Promise<void> {
    const tasting = this.tasting;
    this.close();
    if (!tasting) return;
    void this.tastingReminders.dismissDelivered(tasting.id);
    try {
      const until = await this.tastingService.snooze(tasting);
      const tonight = until.toDateString() === new Date().toDateString();
      void this.toastService.success(this.transloco.translate(tonight ? 'TASTING.SNOOZED_TONIGHT' : 'TASTING.SNOOZED_TOMORROW'));
      void this.tastingReminders.ensurePermission();
    } catch (error) {
      console.error('Report de la notation impossible :', error);
      void this.toastService.error(this.transloco.translate('TASTING.SNOOZE_ERROR'));
    }
  }

  async save(): Promise<void> {
    const tasting = this.tasting;
    const rating = this.selectedRating;
    if (!tasting || rating === null || this.isSaving) return;

    this.isSaving = true;
    try {
      await this.tastingService.rate(tasting, rating);
      void this.tastingReminders.dismissDelivered(tasting.id);
      void this.toastService.success(this.transloco.translate('TASTING.SAVED', { rating }));
      this.close();
    } catch (error) {
      console.error('Notation de la dégustation impossible :', error);
      void this.toastService.error(this.transloco.translate('TASTING.ERROR'));
    } finally {
      this.isSaving = false;
    }
  }
}
