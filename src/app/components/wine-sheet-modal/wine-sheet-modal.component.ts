import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Input, Output, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';

import { createWineForm, wineDetailsFromForm, wineFormValueFrom } from '../../core/forms/wine-form';
import { CellPlacement, UserWine } from '../../core/models/wine.model';
import { environment } from '../../../environments/environment';
import { CaveService } from '../../core/services/cave.service';
import { PairingService } from '../../core/services/pairing.service';
import { TastingReminderService } from '../../core/services/tasting-reminder.service';
import { TastingService } from '../../core/services/tasting.service';
import { DISH_FAMILY_ICONS, DishFamily, dishFamilyLabelKey } from '../../core/types/DishFamily';
import { ToastService } from '../../core/services/toast.service';
import { WINE_TYPE_CONFIG } from '../../core/types/WineType';
import { comparePlacements, formatPlacement } from '../../core/utils/placement.util';
import { WineTypePairings, familiesForWine, verdictFromRating } from '../../core/utils/pairing.util';
import { translateInAllLangs } from '../../core/utils/i18n.util';
import { ratingKeySuffix, withoutDefaultFoodPairing } from '../../core/utils/wine.util';
import { AddWineFormComponent } from '../add-wine-form/add-wine-form.component';
import { CustomModalComponent } from '../custom-modal/custom-modal.component';

/** Fiche détaillée d'un vin, avec modification, notation et retrait d'une bouteille. */
@Component({
  selector: 'app-wine-sheet-modal',
  templateUrl: './wine-sheet-modal.component.html',
  styleUrls: ['./wine-sheet-modal.component.scss'],
  standalone: true,
  imports: [CommonModule, IonicModule, TranslocoModule, ReactiveFormsModule, CustomModalComponent, AddWineFormComponent],
})
export class WineSheetModalComponent {
  @Input({ required: true }) canRemoveBottle = false;
  @Input({ required: true }) wine: UserWine | null = null;
  @Input() isOpen = false;
  @Input() initialBreakpoint = 0.95;
  @Input() breakpoints: number[] = [0, 0.5, 0.7, 0.95];
  @Input() coords: CellPlacement | null = null;
  /** Fiche du catalogue commun : pas de notation ni de retrait, boutons « liste de souhaits » / « mettre en cave ». */
  @Input() catalogueMode = false;
  /** Affiche uniquement les informations de la fiche, sans actions ni notation. */
  @Input() readOnlyMode = false;
  @Input() isWishlisted = false;
  @Output() isOpenChange = new EventEmitter<boolean>();
  @Output() wishlistToggle = new EventEmitter<void>();
  @Output() addToCave = new EventEmitter<void>();

  /**
   * Accord mets-vin : la fiche sert à ouvrir la bouteille repérée dans la cave (`coords`).
   * « Ouvrir » lance la notation habituelle, puis sort la bouteille de la cave.
   */
  @Input() pairingMode = false;
  /** Famille du plat : la note donnée à l'ouverture sert aussi d'avis sur l'accord. */
  @Input() pairingFamily: DishFamily | null = null;
  /** Plat précis de l'accord, gardé dans l'historique des dégustations. */
  @Input() pairingDishId: string | null = null;
  @Output() chooseAnother = new EventEmitter<void>();
  /** La bouteille a été ouverte (notée ou non) et sortie de la cave ; la fiche se ferme ensuite. */
  @Output() bottleOpened = new EventEmitter<void>();

  readonly WINE_TYPE_CONFIG = WINE_TYPE_CONFIG;
  readonly ratingValues = [1, 2, 3, 4, 5];

  isRatingModalOpen = false;
  selectedRating: number | null = null;
  isSavingRating = false;
  isRemovingBottle = false;
  isEditWineModalOpen = false;
  isSavingWine = false;

  private readonly caveService = inject(CaveService);
  private readonly toastService = inject(ToastService);
  private readonly transloco = inject(TranslocoService);
  private readonly fb = inject(FormBuilder);
  private readonly pairingService = inject(PairingService);
  private readonly tastingService = inject(TastingService);
  private readonly tastingReminders = inject(TastingReminderService);

  readonly pairingEnabled = environment.features.pairing;
  readonly familyIcons = DISH_FAMILY_ICONS;
  readonly familyLabelKey = dishFamilyLabelKey;
  /**
   * « Ouvrir » (accord mets-vin) ou « Retirer une bouteille » d'un vin non noté a été touché :
   * la bouteille sera sortie à la fermeture de la notation, si elle a été confirmée.
   */
  isOpeningBottle = false;
  private opening: { placement: CellPlacement; fromPairing: boolean } | null = null;
  /**
   * La notation de l'ouverture a été confirmée (« Enregistrer » ou « Passer »). Fermée autrement
   * (glissement, fond), elle annule la sortie : la bouteille reste en cave.
   */
  private openingConfirmed = false;
  private pairingsCache: { wine: UserWine; value: WineTypePairings } | null = null;

  readonly editWineForm = createWineForm(this.fb);

  get formattedPlacements(): string[] {
    return [...(this.wine?.placements ?? [])].sort(comparePlacements).map((placement) => formatPlacement(placement));
  }

  get canSaveRating(): boolean {
    return this.selectedRating !== null || this.wine?.rating != null;
  }

  get ratingLabelKey(): string {
    return `WINE_SHEET_MODAL.RATING_MODAL.LABEL_${ratingKeySuffix(this.selectedRating ?? 0)}`;
  }

  // ── Accord mets-vin ───────────────────────────────────────

  /** Familles « Se marie avec » (celles cochées sur la fiche, sinon celles du type) et « À éviter ». */
  get typePairings(): WineTypePairings | null {
    const wine = this.wine;
    if (!wine) return null;
    if (this.pairingsCache?.wine !== wine) this.pairingsCache = { wine, value: familiesForWine(wine) };
    return this.pairingsCache.value;
  }

  /**
   * Précisions saisies sur la fiche, sans les accords par défaut d'un type qu'une ancienne fiche
   * gardait en texte : ils sont déjà couverts par la liste des familles.
   */
  get customFoodPairing(): string[] {
    const wine = this.wine;
    if (!wine?.foodPairing.length) return [];
    return withoutDefaultFoodPairing(wine.foodPairing, translateInAllLangs(this.transloco));
  }

  qualityKey(quality: 'perfect' | 'good'): string {
    return quality === 'perfect' ? 'PAIRING.SHEET.PERFECT' : 'PAIRING.SHEET.GOOD';
  }

  /** « Ouvrir » : on note d'abord le vin (notation habituelle), la bouteille sort ensuite. */
  openBottle(): void {
    if (!this.pairingEnabled || !this.wine?.id || !this.coords || this.isOpeningBottle) return;
    this.startRatedRemoval(this.coords, true);
  }

  /** Lance la notation avant de sortir la bouteille ; la sortie a lieu à la fermeture (`onRatingDismissed`). */
  private startRatedRemoval(placement: CellPlacement, fromPairing: boolean): void {
    this.opening = { placement: { row: placement.row, col: placement.col }, fromPairing };
    this.isOpeningBottle = true;
    this.openingConfirmed = false;
    this.openRatingModal();
  }

  /** Notation confirmée (note enregistrée ou passée) : sortie de la bouteille. */
  private async finishOpening(): Promise<void> {
    const wine = this.wine;
    const opening = this.opening;
    this.opening = null;
    if (!wine?.id || !opening) return;
    const { placement, fromPairing } = opening;
    try {
      await this.caveService.removeBottle(wine.id, placement);
      if (fromPairing) {
        void this.toastService.success(this.transloco.translate('PAIRING.CAVE.OPENED', { slot: formatPlacement(placement) }));
        this.bottleOpened.emit();
        // On demande la fermeture et on laisse la modale finir : `isOpenChange` part à la fin (didDismiss),
        // la page peut alors quitter le repérage sans retirer une modale encore à l'écran.
        this.isOpen = false;
      } else {
        this.closeModal();
      }
      // Historique des dégustations : la note reste même si le vin quitte la cave ; sans note, rappel le lendemain.
      // La note est celle de la fiche après la notation : un vin déjà noté dont la notation est passée garde sa note.
      const rating = typeof wine.rating === 'number' ? wine.rating : null;
      this.tastingService
        .recordOpening(wine, fromPairing ? { rating, family: this.pairingFamily, dishId: this.pairingDishId } : { rating })
        .catch((error) => console.error('Enregistrement de la dégustation impossible :', error));
      if (rating === null) void this.tastingReminders.ensurePermission();
    } catch (error) {
      console.error('Sortie de la bouteille impossible :', error);
      void this.toastService.error(this.transloco.translate('WINE_SHEET_MODAL.RATING_MODAL.REMOVE_ERROR'));
    }
  }

  closeModal(): void {
    this.isOpen = false;
    this.isOpenChange.emit(false);
  }

  // ── Modification ──────────────────────────────────────────

  openEditWineModal(): void {
    if (!this.wine) return;

    this.editWineForm.reset(wineFormValueFrom(this.wine, translateInAllLangs(this.transloco)));
    this.closeModal();
    this.isEditWineModalOpen = true;
  }

  closeEditWineModal(): void {
    this.isEditWineModalOpen = false;
  }

  async saveWineEdition(): Promise<void> {
    if (!this.wine?.id || this.isSavingWine) return;
    if (this.editWineForm.invalid) {
      this.editWineForm.markAllAsTouched();
      return;
    }

    this.isSavingWine = true;
    try {
      const details = wineDetailsFromForm(this.editWineForm.getRawValue());
      const updatedWine: UserWine = { ...this.wine, ...details };

      // Une note ou une année d'apogée effacée doit disparaître de la fiche.
      if (details.rating === undefined) delete updatedWine.rating;
      if (details.peakMaturityYear === undefined) delete updatedWine.peakMaturityYear;

      await this.caveService.updateWine(updatedWine);
      this.wine = updatedWine;
      void this.toastService.success(
        this.transloco.translate('WINE_SHEET_MODAL.EDIT_MODAL.SUCCESS', { name: updatedWine.name })
      );
      this.closeEditWineModal();
    } catch (error) {
      console.error('Modification du vin impossible :', error);
      void this.toastService.error(this.transloco.translate('WINE_SHEET_MODAL.EDIT_MODAL.ERROR'));
    } finally {
      this.isSavingWine = false;
    }
  }

  // ── Notation ──────────────────────────────────────────────

  openRatingModal(): void {
    if (!this.wine || this.catalogueMode || this.readOnlyMode) return;

    this.selectedRating = this.wine.rating != null ? Math.round(this.wine.rating * 2) / 2 : null;
    this.isRatingModalOpen = true;
  }

  /** Demande la fermeture de la fenêtre de notation (l'état est remis à zéro dans `onRatingDismissed`). */
  closeRatingModal(): void {
    this.isRatingModalOpen = false;
  }

  /** « Passer » pendant une ouverture : la bouteille sort sans nouvelle note. Hors ouverture : « Annuler ». */
  skipRating(): void {
    if (this.isOpeningBottle) this.openingConfirmed = true;
    this.closeRatingModal();
  }

  /**
   * Fenêtre de notation réellement fermée : remet l'état à zéro. Pendant une ouverture, la bouteille
   * ne sort que si la notation a été confirmée ; sinon (glissement, fond) la sortie est annulée.
   */
  onRatingDismissed(): void {
    this.isRatingModalOpen = false;
    this.selectedRating = null;
    if (this.isOpeningBottle) {
      this.isOpeningBottle = false;
      if (this.openingConfirmed) {
        this.openingConfirmed = false;
        void this.finishOpening();
      } else {
        this.opening = null;
      }
    }
  }

  /** Un clic sur la moitié gauche d'une étoile donne une demi-note ; recliquer retire la note. */
  selectRating(star: number, event: MouseEvent): void {
    const bounds = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const rating = event.detail === 0 || event.clientX - bounds.left > bounds.width / 2 ? star : star - 0.5;

    this.selectedRating = this.selectedRating === rating ? null : rating;
  }

  getRatingIcon(star: number): 'star' | 'star-half' | 'star-outline' {
    if (this.selectedRating === null || this.selectedRating < star - 0.5) return 'star-outline';
    if (this.selectedRating === star - 0.5) return 'star-half';
    return 'star';
  }

  async saveRating(): Promise<void> {
    if (!this.wine?.id || !this.canSaveRating || this.isSavingRating) return;

    this.isSavingRating = true;
    try {
      const wineId = this.wine.id;
      const rating = this.selectedRating;

      await this.caveService.updateWineRating(wineId, rating);
      this.wine = { ...this.wine, rating: rating ?? undefined };
      if (this.isOpeningBottle) this.openingConfirmed = true;
      if (this.isOpeningBottle && this.opening?.fromPairing && this.pairingFamily && rating !== null) {
        // La note donnée en ouvrant la bouteille pour un plat vaut avis sur l'accord.
        this.pairingService
          .recordFeedback(wineId, this.pairingFamily, verdictFromRating(rating))
          .catch((error) => console.error('Enregistrement de l’avis d’accord impossible :', error));
      }

      void this.toastService.success(
        this.transloco.translate(
          rating === null ? 'WINE_SHEET_MODAL.RATING_MODAL.REMOVED' : 'WINE_SHEET_MODAL.RATING_MODAL.SAVED',
          { rating }
        )
      );
      this.closeRatingModal();
    } catch (error) {
      console.error("Enregistrement de la note impossible :", error);
      void this.toastService.error(this.transloco.translate('WINE_SHEET_MODAL.RATING_MODAL.SAVE_ERROR'));
    } finally {
      this.isSavingRating = false;
    }
  }

  // ── Retrait d'une bouteille ───────────────────────────────

  /**
   * Retire la bouteille sélectionnée. Avec l'historique des dégustations (fonction accord mets-vin),
   * un vin non noté passe d'abord par la notation (comme « Ouvrir ») ; un vin déjà noté sort directement,
   * avec sa note. Sans cette fonction, la bouteille sort directement, sans historique.
   */
  async removeBottle(placement: CellPlacement): Promise<void> {
    if (!this.wine?.id || this.isRemovingBottle || this.isOpeningBottle) return;
    if (this.pairingEnabled && typeof this.wine.rating !== 'number') {
      this.startRatedRemoval(placement, false);
      return;
    }

    this.isRemovingBottle = true;
    try {
      const wine = this.wine;
      await this.caveService.removeBottle(wine.id!, placement);
      this.closeModal();
      // Toute bouteille retirée entre dans l'historique, avec la note du vin (note moyenne du Dashboard).
      if (this.pairingEnabled) {
        this.tastingService
          .recordOpening(wine, { rating: wine.rating ?? null })
          .catch((error) => console.error('Enregistrement de la dégustation impossible :', error));
      }
    } catch (error) {
      console.error('Retrait de la bouteille impossible :', error);
      void this.toastService.error(this.transloco.translate('WINE_SHEET_MODAL.RATING_MODAL.REMOVE_ERROR'));
    } finally {
      this.isRemovingBottle = false;
    }
  }
}
