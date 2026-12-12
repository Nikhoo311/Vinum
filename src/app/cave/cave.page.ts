import { CommonModule, Location } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { IonicModule, NavController } from '@ionic/angular';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { Observable, map } from 'rxjs';

import { environment } from '../../environments/environment';

import { AddWineFormComponent } from '../components/add-wine-form/add-wine-form.component';
import { CellarCellComponent } from '../components/cellar-cell/cellar-cell.component';
import { CustomModalComponent } from '../components/custom-modal/custom-modal.component';
import { SearchBarComponent, SearchableItem } from '../components/search-bar/search-bar.component';
import { WineSheetModalComponent } from '../components/wine-sheet-modal/wine-sheet-modal.component';
import { createWineForm, emptyWineFormValue, wineDetailsFromForm } from '../core/forms/wine-form';
import { CatalogueScope } from '../core/models/catalogue-wine.model';
import { CaveSlot, CellPlacement, UserWine } from '../core/models/wine.model';
import { AuthService } from '../core/services/auth.service';
import { CatalogueService } from '../core/services/catalogue.service';
import { CaveService } from '../core/services/cave.service';
import { ToastService } from '../core/services/toast.service';
import { DishFamily, dishFamilyLabelKey, dishLabelKey, findDish, isDishFamily } from '../core/types/DishFamily';
import { WINE_TYPE_CONFIG } from '../core/types/WineType';
import { errorCodeOf } from '../core/utils/error.util';
import { comparePlacements, findFreePlacements, formatPlacement } from '../core/utils/placement.util';
import { searchItems } from '../core/utils/search.util';

/** Clés de traduction des erreurs d'ajout, selon le code d'erreur Firestore. */
const ADD_WINE_ERROR_KEYS: Readonly<Record<string, string>> = {
  'permission-denied': 'CAVE.ADD_WINE.ERRORS.PERMISSION_DENIED',
  unavailable: 'CAVE.ADD_WINE.ERRORS.UNAVAILABLE',
  'invalid-argument': 'CAVE.ADD_WINE.ERRORS.INVALID_DATA',
};

@Component({
  selector: 'app-cave',
  standalone: true,
  templateUrl: './cave.page.html',
  styleUrls: ['./cave.page.scss'],
  imports: [
    CommonModule,
    IonicModule,
    CellarCellComponent,
    WineSheetModalComponent,
    SearchBarComponent,
    TranslocoPipe,
    ReactiveFormsModule,
    CustomModalComponent,
    AddWineFormComponent,
  ],
})
export class CavePage implements OnInit {
  readonly caveService = inject(CaveService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly toastService = inject(ToastService);
  private readonly transloco = inject(TranslocoService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly navCtrl = inject(NavController);

  readonly WINE_TYPE_CONFIG = WINE_TYPE_CONFIG;
  readonly catalogueEnabled = environment.features.catalogue;
  /** Vrai seulement quand le catalogue commun est chargé et vide (pendant le chargement, le bouton reste actif). */
  readonly catalogueEmpty$ = inject(CatalogueService).communityWines$.pipe(map((wines) => wines.length === 0));

  /** Repérage d'une bouteille pour un accord mets-vin (`cave?highlight=r-c&wine=…&family=…&dish=…`). */
  highlight: { placement: CellPlacement; wineId: string; family: DishFamily | null; dishId: string | null } | null = null;
  /** Fiche à ouvrir dès que la cave est chargée (`cave?open=<wineId>`, alerte d'apogée). */
  private requestedWineId: string | null = null;
  pullWine: UserWine | null = null;
  isPullSheetOpen = false;
  /** Action à lancer une fois la fiche réellement fermée (la retirer avant casse la modale). */
  private afterPullSheetClose: (() => void) | null = null;

  /** Grille de la cave, regroupée par rangée. */
  gridRows$!: Observable<CaveSlot[][]>;

  isSheetOpen = false;
  isAddWineSheetOpen = false;
  isSubmittingWine = false;
  wine: UserWine | null = null;
  coords: CellPlacement | null = null;
  newWineCoords: CellPlacement | null = null;

  /** Choix de la source (Catalogue / Mes fiches) après un appui sur une case vide. */
  isAddChoiceOpen = false;
  choiceCoords: CellPlacement | null = null;
  /** Navigation à lancer une fois la modale de choix réellement fermée (sinon son fond reste bloquant). */
  private pendingNavigation: (() => Promise<boolean>) | null = null;

  searchableItems: SearchableItem[] = [];
  matchedIds = new Set<string>();
  searchActive = false;
  private searchQuery = '';

  readonly wineForm = createWineForm(this.fb);

  ngOnInit(): void {
    this.gridRows$ = this.caveService.grid$.pipe(map((slots) => this.groupSlotsByRow(slots)));

    this.caveService.wines$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((wines) => {
        this.searchableItems = this.toSearchableItems(wines);
        this.refreshSearch();
        this.resolveHighlight(wines);
        this.openRequestedWine(wines);
      });

    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const openId = params.get('open');
      if (openId) {
        this.requestedWineId = openId;
        this.openRequestedWine(this.caveService.cave);
        return;
      }
      const [row, col] = (params.get('highlight') ?? '').split('-').map(Number);
      const wineId = params.get('wine');
      if (!wineId || !Number.isInteger(row) || !Number.isInteger(col)) {
        this.resetHighlight();
        return;
      }
      const family = params.get('family');
      this.highlight = { placement: { row, col }, wineId, family: isDishFamily(family) ? family : null, dishId: params.get('dish') };
      this.pullWine = null;
      this.resolveHighlight(this.caveService.cave);
    });

    this.wineForm.controls.vintage.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.wineForm.controls.peakMaturityYear.updateValueAndValidity({ emitEvent: false }));
  }

  get occupiedCount(): number {
    return this.caveService.occupiedCount;
  }

  get totalCapacity(): number {
    return this.caveService.totalCapacity;
  }

  get user() {
    return this.auth.currentUser;
  }

  get caveConfig() {
    return this.caveService.caveConfig;
  }

  get maxNewWineQuantity(): number {
    return Math.max(1, this.totalCapacity - this.occupiedCount);
  }

  // ── Recherche ─────────────────────────────────────────────

  onSearchQuery(query: string): void {
    this.searchQuery = query;
    this.refreshSearch();
  }

  private refreshSearch(): void {
    this.searchActive = this.searchQuery.trim().length > 0;
    this.matchedIds = new Set(searchItems(this.searchableItems, this.searchQuery).map((item) => item.id));
  }

  /** Une case est affichée si aucune recherche n'est active, ou si son vin correspond. */
  isSlotVisible(slot: CaveSlot): boolean {
    return !this.searchActive || (!!slot.wine?.id && this.matchedIds.has(slot.wine.id));
  }

  // ── Grille ────────────────────────────────────────────────

  onCellTap(slot: CaveSlot): void {
    if (slot.wine) {
      this.wine = slot.wine;
      this.coords = { row: slot.row, col: slot.col };
      this.isSheetOpen = true;
    } else {
      this.onEmptyCellTap(slot);
    }
  }

  isChoiceSlot(slot: CaveSlot): boolean {
    const target = this.choiceCoords;
    return !!target && slot.row === target.row && slot.col === target.col;
  }

  goToCatalogue(scope: CatalogueScope): void {
    const coords = this.choiceCoords;
    if (!coords) return;
    this.pendingNavigation = () =>
      this.router.navigate(['/catalogue'], { queryParams: { scope, slot: formatPlacement(coords), from: 'cave' } });
    this.isAddChoiceOpen = false; // la navigation part dans closeAddChoice()
  }

  closeAddChoice(): void {
    this.isAddChoiceOpen = false;
    this.choiceCoords = null;
    const go = this.pendingNavigation;
    this.pendingNavigation = null;
    void go?.();
  }

  private onEmptyCellTap(slot: CaveSlot): void {
    if (this.highlight) return; // repérage d'un accord : on n'ajoute rien
    if (!this.catalogueEnabled) {
      this.openAddWineSheet(slot.row, slot.col);
      return;
    }
    this.choiceCoords = { row: slot.row, col: slot.col };
    this.isAddChoiceOpen = true;
  }

  formatCoords(slot: CaveSlot): string {
    return formatPlacement(slot);
  }

  // ── Repérage (accord mets-vin) ────────────────────────────

  isHighlighted(slot: CaveSlot): boolean {
    const target = this.highlight?.placement;
    return !!target && slot.row === target.row && slot.col === target.col;
  }

  isDimmed(slot: CaveSlot): boolean {
    return !!this.highlight && !!slot.wine && !this.isHighlighted(slot);
  }

  get pullSlot(): string {
    return formatPlacement(this.highlight?.placement);
  }

  /** Plat du repérage : nom du plat, sinon famille. */
  get pullDishLabel(): string {
    const highlight = this.highlight;
    if (!highlight) return '';
    const dish = findDish(highlight.dishId);
    if (dish) return this.transloco.translate(dishLabelKey(dish.id));
    return highlight.family ? this.transloco.translate(dishFamilyLabelKey(highlight.family)) : '';
  }

  /**
   * Bouteille ouverte : une fois la fiche fermée, retour au Dashboard, en vidant les pages de
   * l'accord de l'onglet (sinon « Retour » ou l'onglet ramèneraient aux résultats).
   */
  onBottleOpened(): void {
    this.afterPullSheetClose = () => void this.navCtrl.navigateRoot('/home', { animated: false });
  }

  /** Retour aux résultats de l'accord pour choisir une autre bouteille. */
  chooseAnother(): void {
    const highlight = this.highlight;
    this.closePullSheet(() => {
      if (highlight?.family) {
        void this.router.navigate(['/home/pairing/results'], {
          queryParams: { family: highlight.family, dish: highlight.dishId ?? undefined },
        });
      } else {
        this.location.back();
      }
    });
  }

  /** Bouton « × » du bandeau de repérage. */
  exitHighlight(): void {
    this.closePullSheet();
  }

  /** La fiche s'est fermée (bouton, geste ou fermeture demandée) : on quitte le repérage. */
  onPullSheetChange(open: boolean): void {
    if (open) return;
    const next = this.afterPullSheetClose;
    this.afterPullSheetClose = null;
    void this.finishHighlight().then(() => next?.());
  }

  /**
   * Ferme la fiche, puis lance `then` une fois la fermeture terminée (voir `onPullSheetChange`).
   * Sans fiche ouverte, termine tout de suite.
   */
  private closePullSheet(then?: () => void): void {
    if (!this.isPullSheetOpen) {
      void this.finishHighlight().then(() => then?.());
      return;
    }
    this.afterPullSheetClose = then ?? null;
    this.isPullSheetOpen = false;
  }

  /** Retire les paramètres de l'adresse, pour que l'onglet Ma cave ne rouvre pas la fiche au retour. */
  private async finishHighlight(): Promise<void> {
    if (!this.highlight) return;
    this.resetHighlight();
    await this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
  }

  cellId(slot: CaveSlot): string {
    return `cave-cell-${slot.row}-${slot.col}`;
  }

  private resolveHighlight(wines: readonly UserWine[]): void {
    const highlight = this.highlight;
    // On attend la première lecture de la cave (une cave vide doit aussi donner « introuvable »).
    if (!highlight || this.pullWine || !this.caveService.isLoaded) return;
    const wine = wines.find((candidate) => candidate.id === highlight.wineId);
    const stillThere = wine?.placements.some((p) => p.row === highlight.placement.row && p.col === highlight.placement.col);
    if (!wine || !stillThere) {
      void this.toastService.error(this.transloco.translate('PAIRING.CAVE.NOT_FOUND'));
      void this.finishHighlight();
      return;
    }
    this.pullWine = wine;
    this.isPullSheetOpen = true;
    // La grille doit être rendue avant de pouvoir faire défiler jusqu'à la case.
    setTimeout(() => {
      document
        .getElementById(`cave-cell-${highlight.placement.row}-${highlight.placement.col}`)
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 350);
  }

  /** Ouvre la fiche demandée par `?open=<wineId>` (Dashboard, notification d'apogée), sur sa première bouteille. */
  private openRequestedWine(wines: readonly UserWine[]): void {
    const wineId = this.requestedWineId;
    if (!wineId || !this.caveService.isLoaded) return;
    this.requestedWineId = null;
    // On retire le paramètre : revenir sur l'onglet Ma cave ne doit pas rouvrir la fiche.
    void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });

    const wine = wines.find((candidate) => candidate.id === wineId);
    const placement = wine ? [...wine.placements].sort(comparePlacements)[0] : undefined;
    if (!wine || !placement) {
      void this.toastService.error(this.transloco.translate('CAVE.WINE_NOT_FOUND'));
      return;
    }
    this.wine = wine;
    this.coords = { row: placement.row, col: placement.col };
    this.isSheetOpen = true;
    setTimeout(() => document.getElementById(`cave-cell-${placement.row}-${placement.col}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 350);
  }

  private resetHighlight(): void {
    this.highlight = null;
    this.pullWine = null;
    this.isPullSheetOpen = false;
  }

  // ── Ajout d'un vin ────────────────────────────────────────

  openAddWineSheet(row: number, col: number): void {
    this.newWineCoords = { row, col };
    this.wineForm.reset(emptyWineFormValue());
    this.wineForm.controls.quantity.setValidators(this.quantityValidators());
    this.wineForm.controls.quantity.updateValueAndValidity();
    this.isAddWineSheetOpen = true;
  }

  closeAddWineSheet(): void {
    this.isAddWineSheetOpen = false;
    this.newWineCoords = null;
  }

  async submitNewWine(): Promise<void> {
    const ownerId = this.user?.id;
    if (this.isSubmittingWine) return;
    if (this.wineForm.invalid || !this.newWineCoords || !ownerId) {
      this.wineForm.markAllAsTouched();
      return;
    }

    const value = this.wineForm.getRawValue();
    const quantity = Number(value.quantity);
    const { rows, cols } = this.caveService.caveConfig;
    const placements = findFreePlacements(rows, cols, this.caveService.cave, this.newWineCoords, quantity);

    if (placements.length !== quantity) {
      void this.toastService.error(this.transloco.translate('CAVE.ADD_WINE.NOT_ENOUGH_SLOTS'));
      return;
    }

    this.isSubmittingWine = true;
    try {
      await this.caveService.addWine({
        ownerId,
        isCustom: true,
        ...wineDetailsFromForm(value),
        placements,
      });
      void this.toastService.success(this.transloco.translate('CAVE.ADD_WINE.SUCCESS'));
      this.closeAddWineSheet();
    } catch (error) {
      console.error("Erreur lors de l'ajout du vin :", error);
      void this.toastService.error(this.transloco.translate(this.addWineErrorKey(error)));
    } finally {
      this.isSubmittingWine = false;
    }
  }

  // ── Internes ──────────────────────────────────────────────

  private toSearchableItems(wines: readonly UserWine[]): SearchableItem[] {
    return wines.map((wine) => ({
      id: wine.id ?? '',
      label: wine.name,
      subtitle: `${wine.domain} · ${wine.vintage}`,
      tag: wine.placements.map((placement) => formatPlacement(placement)).join(', '),
      keywords: [wine.name, wine.domain, wine.region, wine.appellation, wine.grapeVariety],
      placementCount: wine.placements.length || 1,
    }));
  }

  private groupSlotsByRow(slots: CaveSlot[]): CaveSlot[][] {
    return slots.reduce<CaveSlot[][]>((rows, slot) => {
      (rows[slot.row] ??= []).push(slot);
      return rows;
    }, []);
  }

  private quantityValidators() {
    return [Validators.required, Validators.min(1), Validators.max(this.maxNewWineQuantity)];
  }

  private addWineErrorKey(error: unknown): string {
    const code = errorCodeOf(error);
    return (code && ADD_WINE_ERROR_KEYS[code]) || 'CAVE.ADD_WINE.ERRORS.DEFAULT';
  }
}
