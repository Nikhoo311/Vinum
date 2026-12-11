import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { AlertController, IonicModule } from '@ionic/angular';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';
import { combineLatest } from 'rxjs';

import { environment } from '../../environments/environment';
import { TastingRatingModalComponent } from '../components/tasting-rating-modal/tasting-rating-modal.component';
import { WineSheetModalComponent } from '../components/wine-sheet-modal/wine-sheet-modal.component';
import { Tasting } from '../core/models/tasting.model';
import { User } from '../core/models/user.model';
import { UserWine } from '../core/models/wine.model';
import { AuthService } from '../core/services/auth.service';
import { CatalogueService } from '../core/services/catalogue.service';
import { CaveService } from '../core/services/cave.service';
import { MaturityNotificationService } from '../core/services/maturity-notification.service';
import { PairingService } from '../core/services/pairing.service';
import { StarWineService } from '../core/services/star-wine.service';
import { ToastService } from '../core/services/toast.service';
import { TastingService } from '../core/services/tasting.service';
import { DISH_FAMILY_ICONS, DishFamily, dishFamilyLabelKey, dishLabelKey, findDish } from '../core/types/DishFamily';
import { WINE_TYPE_CONFIG, WineType } from '../core/types/WineType';
import { CaveStats, RegionDistribution, fillPercentage, percentageOf } from '../core/utils/cave-stats.util';
import { CatalogueWine } from '../core/models/catalogue-wine.model';
import { pickWishlisted } from '../core/utils/catalogue.util';
import { MaturedWine, maturedWines } from '../core/utils/maturity.util';
import { shortcutFamilies } from '../core/utils/pairing.util';
import { TastingRating, averageTastingRating, daysSinceOpening, tastingsToRate } from '../core/utils/tasting.util';

/** Note moyenne affichée, et sa source (historique des dégustations ou vins notés de la cave). */
type CombinedRating = TastingRating & { fromCave: boolean };

@Component({
  selector: 'app-home',
  templateUrl: 'home.page.html',
  styleUrls: ['home.page.scss'],
  standalone: true,
  imports: [CommonModule, IonicModule, TranslocoModule, WineSheetModalComponent, TastingRatingModalComponent],
})
export class HomePage implements OnInit {
  readonly WINE_TYPE_CONFIG = WINE_TYPE_CONFIG;
  readonly features = environment.features;

  isSheetOpen = false;

  /**
   * Nombre de vins de la liste de souhaits, compté comme dans le Catalogue : seuls les vins encore
   * présents dans le catalogue (communautaire ou personnel) comptent. La liste locale garde aussi
   * des identifiants de fiches supprimées ou retirées, qui faussaient le total.
   */
  wishlistCount = 0;
  private wishlistIds: ReadonlySet<string> = new Set();
  private catalogueWines: CatalogueWine[] = [];

  private readonly authService = inject(AuthService);
  private readonly caveService = inject(CaveService);
  private readonly starWineService = inject(StarWineService);
  private readonly catalogueService = inject(CatalogueService);
  private readonly router = inject(Router);
  private readonly transloco = inject(TranslocoService);
  private readonly tastingService = inject(TastingService);
  private readonly maturity = inject(MaturityNotificationService);
  private readonly pairingService = inject(PairingService);
  private readonly alertController = inject(AlertController);
  private readonly toastService = inject(ToastService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  /** Dégustations (historique) : note moyenne et bouteilles à noter. */
  tastings: Tasting[] = [];
  ratingTasting: Tasting | null = null;
  isTastingRatingOpen = false;
  /** Dégustation à noter demandée par un rappel (`/home?rate=<id>`), en attente de chargement. */
  private requestedTastingId: string | null = null;
  private ratingCache: { tastings: unknown; stats: unknown; value: CombinedRating } | null = null;
  private toRateCache: { tastings: unknown; day: string; value: Tasting[] } | null = null;
  /** Vins de la cave et alertes d'apogée déjà ouvertes : vins à leur apogée de la carte « À noter ». */
  private wines: readonly UserWine[] = [];
  private seenMaturity: ReadonlySet<string> = new Set();
  private maturedCache: { wines: unknown; seen: unknown; day: string; value: MaturedWine[] } | null = null;

  private readonly numberFormats = new Map<string, Intl.NumberFormat>();
  private shortcutsCache: { favorite: WineType | null; items: { family: DishFamily; icon: string; labelKey: string }[] } | null = null;

  ngOnInit(): void {
    this.tastingService.tastings$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((tastings) => {
      this.tastings = tastings;
      this.openRequestedTasting();
    });
    this.caveService.wines$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((wines) => (this.wines = wines));
    if (this.features.catalogue) {
      // La liste est relue aussi à la connexion : au démarrage, l'utilisateur n'est pas encore connu.
      combineLatest([this.authService.currentUser$, this.catalogueService.communityWines$, this.catalogueService.personalWines$])
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe(([, community, personal]) => {
          this.wishlistIds = this.catalogueService.loadWishlist();
          this.catalogueWines = [...community, ...personal];
          this.refreshWishlistCount();
        });
    }
    this.maturity.seen$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((seen) => (this.seenMaturity = seen));
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const id = params.get('rate');
      if (!id) return;
      this.requestedTastingId = id;
      this.openRequestedTasting();
    });
  }

  /** Badge « Nouveau » et halo de la carte d'accord, retirés à la première interaction avec la carte. */
  showPairingNew = false;

  ionViewWillEnter(): void {
    if (this.features.pairing) this.showPairingNew = !this.pairingService.isDiscovered();
    if (this.features.catalogue) {
      this.wishlistIds = this.catalogueService.loadWishlist();
      this.refreshWishlistCount();
    }
  }

  get user(): User | null {
    return this.authService.currentUser;
  }

  /** Statistiques de la cave (mémorisées par le service tant que les vins ne changent pas). */
  private get stats(): CaveStats {
    return this.caveService.stats;
  }

  get totalBottles(): number {
    return this.stats.totalBottles;
  }

  /**
   * Note moyenne : notes des bouteilles retirées de la cave (historique des dégustations). Tant qu'aucune
   * dégustation n'est notée (compte antérieur à l'historique) et que le compteur n'a jamais été remis à zéro,
   * c'est la moyenne des vins notés de la cave.
   */
  get averageRating(): number {
    return this.combinedRating.average;
  }

  get ratedWinesCount(): number {
    return this.combinedRating.count;
  }

  /** La note moyenne vient des vins de la cave (aucune dégustation notée) : texte d'aide adapté. */
  get averageRatingFromCave(): boolean {
    return this.combinedRating.fromCave;
  }

  private get combinedRating(): CombinedRating {
    const stats = this.stats;
    let cache = this.ratingCache;
    if (cache?.tastings !== this.tastings || cache.stats !== stats) {
      const fromTastings = averageTastingRating(this.tastings);
      const value: CombinedRating =
        fromTastings.count === 0 && stats.ratedCount > 0 && !this.tastingService.hasResetRatings()
          ? { average: stats.averageRating, count: stats.ratedCount, fromCave: true }
          : { ...fromTastings, fromCave: false };
      cache = { tastings: this.tastings, stats, value };
      this.ratingCache = cache;
    }
    return cache.value;
  }

  /** « Réinitialiser le compteur » (bouton ⓘ de la note moyenne) : supprime les notes des dégustations, après confirmation. */
  async resetAverageRating(): Promise<void> {
    const alert = await this.alertController.create({
      mode: 'ios',
      header: this.transloco.translate('HOME.AVERAGE_RATING_INFO.RESET_TITLE'),
      message: this.transloco.translate('HOME.AVERAGE_RATING_INFO.RESET_CONFIRM'),
      buttons: [
        { text: this.transloco.translate('COMMON.CANCEL'), role: 'cancel' },
        { text: this.transloco.translate('HOME.AVERAGE_RATING_INFO.RESET_ACTION'), role: 'destructive' },
      ],
    });
    await alert.present();
    const { role } = await alert.onDidDismiss();
    if (role !== 'destructive') return;

    try {
      await this.tastingService.resetRatings();
      this.ratingCache = null;
      void this.toastService.success(this.transloco.translate('HOME.AVERAGE_RATING_INFO.RESET_SUCCESS'));
    } catch (error) {
      console.error('Remise à zéro de la note moyenne impossible :', error);
      void this.toastService.error(this.transloco.translate('HOME.AVERAGE_RATING_INFO.RESET_ERROR'));
    }
  }

  // ── Dégustations à noter ──────────────────────────────────

  get tastingsToRate(): Tasting[] {
    // Recalcul à chaque heure : une notation reportée (« Plus tard ») revient à 20 h.
    const now = new Date();
    const day = `${now.toDateString()} ${now.getHours()}`;
    if (this.toRateCache?.tastings !== this.tastings || this.toRateCache.day !== day) {
      this.toRateCache = { tastings: this.tastings, day, value: tastingsToRate(this.tastings, new Date()) };
    }
    return this.toRateCache.value;
  }

  /** « Ouverte hier · Saumon grillé » */
  private refreshWishlistCount(): void {
    this.wishlistCount = pickWishlisted(this.catalogueWines, this.wishlistIds).length;
  }

  /** Vins arrivés à leur apogée (depuis moins de 30 jours, pas encore ouverts depuis la carte). */
  get maturedWines(): MaturedWine[] {
    if (!this.features.maturityAlerts) return [];
    const day = new Date().toDateString();
    let cache = this.maturedCache;
    if (cache?.wines !== this.wines || cache.seen !== this.seenMaturity || cache.day !== day) {
      cache = { wines: this.wines, seen: this.seenMaturity, day, value: maturedWines(this.wines, new Date(), this.seenMaturity) };
      this.maturedCache = cache;
    }
    return cache.value;
  }

  /** Lignes de la carte « À noter » : bouteilles à noter et vins à leur apogée. */
  get hasNotes(): boolean {
    return (this.features.pairing && this.tastingsToRate.length > 0) || this.maturedWines.length > 0;
  }

  openMaturedWine(item: MaturedWine): void {
    this.maturity.openWine(item.wine);
  }

  openedLabel(tasting: Tasting): string {
    const days = daysSinceOpening(tasting.openedAt, new Date());
    const when =
      days === 0
        ? this.transloco.translate('TASTING.OPENED_TODAY')
        : days === 1
          ? this.transloco.translate('TASTING.OPENED_YESTERDAY')
          : this.transloco.translate('TASTING.OPENED_DAYS', { count: days });
    const dish = findDish(tasting.dishId);
    const dishLabel = dish
      ? this.transloco.translate(dishLabelKey(dish.id))
      : tasting.family
        ? this.transloco.translate(dishFamilyLabelKey(tasting.family))
        : '';
    return dishLabel ? `${when} · ${dishLabel}` : when;
  }

  openTastingRating(tasting: Tasting): void {
    this.ratingTasting = tasting;
    this.isTastingRatingOpen = true;
  }

  /**
   * Ouvre la notation demandée par un rappel, dès que l'historique est chargé. Une dégustation disparue
   * (purgée, réinitialisée, supprimée) clôt la demande avec un message.
   */
  private openRequestedTasting(): void {
    const id = this.requestedTastingId;
    if (!id || !this.tastingService.isLoaded) return;
    this.requestedTastingId = null;
    void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
    const tasting = this.tastingService.findTasting(id);
    if (!tasting) {
      void this.toastService.error(this.transloco.translate('TASTING.NOT_FOUND'));
      return;
    }
    if (typeof tasting.rating !== 'number') this.openTastingRating(tasting);
  }

  get starWine(): UserWine | null {
    return this.starWineService.star;
  }

  /** Valeur qui a désigné le vin star (« 32 € / bouteille », « ★ 4,8 / 5 »…). */
  get starWineMetric(): string {
    const { ranking, criterion } = this.starWineService.result;
    return ranking.length ? this.starWineService.describe(ranking[0], criterion) : '';
  }

  /** Nom du critère appliqué, pour l'infobulle. */
  get starWineCriterionLabel(): string {
    return this.starWineService.criterionLabel(this.starWineService.result.criterion);
  }

  goToStarWineSettings(): void {
    void this.router.navigate(['/settings/star-wine']);
  }

  get regionEntries(): RegionDistribution[] {
    return this.stats.regions;
  }

  /** Valeur de la cave en notation compacte (« 1,2k »), selon la langue active. */
  get formattedTotalValue(): string {
    return this.format({ notation: 'compact', compactDisplay: 'short', maximumFractionDigits: 2 }, this.stats.totalValue)
      .replace(/\s/g, '');
  }

  /** Taux de remplissage de la cave, avec deux décimales (« 12,50 »). */
  get wineCaveFillPercentage(): string {
    const percentage = fillPercentage(this.totalBottles, this.caveService.totalCapacity);
    return this.format({ minimumFractionDigits: 2, maximumFractionDigits: 2 }, percentage);
  }

  distributionEntries(): [WineType, number][] {
    return this.stats.distributionEntries;
  }

  distributionPercentage(count: number): number {
    return percentageOf(count, this.totalBottles);
  }

  regionTypePercentage(regionBottles: number, typeBottles: number): number {
    return percentageOf(typeBottles, regionBottles);
  }

  wineTypeColor(type: WineType): string {
    const colorSuffix = WINE_TYPE_CONFIG[type].gradientColor === 'accent' ? '-accent' : '';
    return `var(--wine-${type}${colorSuffix})`;
  }

  openSheet(): void {
    this.isSheetOpen = !this.isSheetOpen;
  }

  goToCave(): void {
    void this.router.navigate(['/cave']);
  }

  goToCatalogue(): void {
    if (this.features.catalogue) void this.router.navigate(['/catalogue']);
  }

  // ── Accord mets-vin ───────────────────────────────────────

  /** Raccourcis de la carte « Accord mets-vin » : familles qui vont le mieux avec le type préféré. */
  get pairingShortcuts(): { family: DishFamily; icon: string; labelKey: string }[] {
    const favorite = this.user?.favoriteWineType ?? null;
    if (this.shortcutsCache?.favorite !== favorite) {
      this.shortcutsCache = {
        favorite,
        items: shortcutFamilies(favorite).map((family) => ({
          family,
          icon: DISH_FAMILY_ICONS[family],
          labelKey: `PAIRING.SHORT.${family.toUpperCase()}`,
        })),
      };
    }
    return this.shortcutsCache.items;
  }

  /** Toute interaction avec la carte d'accord (recherche, raccourci, carte) retire le badge et le halo. */
  discoverPairing(): void {
    if (!this.showPairingNew) return;
    this.showPairingNew = false;
    this.pairingService.markDiscovered();
  }

  openPairing(): void {
    void this.router.navigate(['/home/pairing']);
  }

  /** Un raccourci mène directement aux résultats. */
  openPairingFamily(family: DishFamily): void {
    void this.router.navigate(['/home/pairing/results'], { queryParams: { family } });
  }

  private format(options: Intl.NumberFormatOptions, value: number): string {
    const locale = this.transloco.getActiveLang();
    const key = `${locale}|${JSON.stringify(options)}`;

    let formatter = this.numberFormats.get(key);
    if (!formatter) {
      formatter = new Intl.NumberFormat(locale, options);
      this.numberFormats.set(key, formatter);
    }
    return formatter.format(value);
  }
}
