import { CommonModule } from '@angular/common';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';
import { Observable, combineLatest, map, of } from 'rxjs';

import { environment } from '../../environments/environment';
import { TopbarBackButtonComponent } from '../components/topbar-back-button/topbar-back-button.component';
import { CatalogueWine } from '../core/models/catalogue-wine.model';
import { UserWine } from '../core/models/wine.model';
import { CatalogueService } from '../core/services/catalogue.service';
import { CaveService } from '../core/services/cave.service';
import { PairingService } from '../core/services/pairing.service';
import { ToastService } from '../core/services/toast.service';
import {
  DishFamily,
  DishSuggestion,
  Preparation,
  dishFamilyLabelKey,
  dishLabelKey,
  findDish,
  isDishFamily,
  isPreparation,
  preparationLabelKey,
} from '../core/types/DishFamily';
import { WINE_TYPE_CONFIG, WineType } from '../core/types/WineType';
import {
  MaturityStatus,
  PairingReason,
  ScoredPairing,
  isReadyToDrink,
  rankCatalogueIdeas,
  rankPairings,
} from '../core/utils/pairing.util';
import { comparePlacements } from '../core/utils/placement.util';
import { normalizeText } from '../core/utils/wine.util';

interface ResultsView {
  family: DishFamily;
  preparation: Preparation | null;
  dish: DishSuggestion | undefined;
  matches: ScoredPairing<UserWine>[];
  closest: ScoredPairing<UserWine> | null;
  ideas: ScoredPairing<CatalogueWine>[];
}

/** Accord mets-vin, étape 2 : les vins de la cave qui s'accordent, ou de quoi la compléter. */
@Component({
  selector: 'app-pairing-results',
  standalone: true,
  templateUrl: './pairing-results.page.html',
  styleUrls: ['./pairing-results.page.scss'],
  imports: [CommonModule, IonicModule, TranslocoModule, TopbarBackButtonComponent],
})
export class PairingResultsPage implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly transloco = inject(TranslocoService);
  private readonly caveService = inject(CaveService);
  private readonly catalogueService = inject(CatalogueService);
  private readonly pairingService = inject(PairingService);
  private readonly toastService = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  readonly WINE_TYPE_CONFIG = WINE_TYPE_CONFIG;
  readonly catalogueEnabled = environment.features.catalogue;

  view: ResultsView | null = null;
  onlyReady = false;
  whyOpen = false;
  wishlist = new Set<string>();

  ngOnInit(): void {
    // Idées : catalogue commun et fiches personnelles (un vin ajouté par l'utilisateur compte aussi).
    const catalogue$: Observable<CatalogueWine[]> = this.catalogueEnabled
      ? combineLatest([this.catalogueService.communityWines$, this.catalogueService.personalWines$]).pipe(
          map(([community, personal]) => {
            const byId = new Map<string, CatalogueWine>();
            [...community, ...personal].forEach((wine) => byId.set(wine.id, wine));
            return [...byId.values()];
          }),
        )
      : of([]);

    combineLatest([this.route.queryParamMap, this.caveService.wines$, this.pairingService.feedback$, catalogue$])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([params, wines, , catalogueWines]) => {
        const family = params.get('family');
        if (!isDishFamily(family)) {
          void this.router.navigate(['/home/pairing'], { replaceUrl: true });
          return;
        }
        const prep = params.get('prep');
        const request = { family, preparation: isPreparation(prep) ? prep : null };
        const context = this.pairingService.context();
        const { matches, closest } = rankPairings(wines, request, context);
        const ideas = rankCatalogueIdeas(this.markInCave(catalogueWines, wines), request, context, 5);
        this.view = { family, preparation: request.preparation, dish: findDish(params.get('dish')), matches, closest, ideas };
      });
  }

  ionViewWillEnter(): void {
    if (this.catalogueEnabled) this.wishlist = this.catalogueService.loadWishlist();
  }

  // ── Affichage ─────────────────────────────────────────────

  /** Libellé du plat : nom du plat choisi, sinon famille (et préparation). */
  get dishLabel(): string {
    const view = this.view;
    if (!view) return '';
    if (view.dish) return this.transloco.translate(dishLabelKey(view.dish.id));
    const family = this.transloco.translate(dishFamilyLabelKey(view.family));
    return view.preparation ? `${family} · ${this.transloco.translate(preparationLabelKey(view.preparation))}` : family;
  }

  get readyCount(): number {
    return this.view?.matches.filter((pairing) => isReadyToDrink(pairing.maturity)).length ?? 0;
  }

  /** Vins affichés selon le filtre « Prêts à boire ». */
  get shown(): ScoredPairing<UserWine>[] {
    const matches = this.view?.matches ?? [];
    return this.onlyReady ? matches.filter((pairing) => isReadyToDrink(pairing.maturity)) : matches;
  }

  get best(): ScoredPairing<UserWine> | null {
    return this.shown[0] ?? null;
  }

  get others(): ScoredPairing<UserWine>[] {
    return this.shown.slice(1);
  }

  get wishlistedIdeas(): number {
    return this.view?.ideas.filter((idea) => this.wishlist.has(idea.wine.id ?? '')).length ?? 0;
  }

  typeTint(type: WineType): string {
    const color = WINE_TYPE_CONFIG[type].gradientColor === 'accent' ? `var(--wine-${type}-accent)` : `var(--wine-${type})`;
    return `color-mix(in srgb, ${color} 30%, var(--mc-bg-card))`;
  }

  scoreRing(score: number): string {
    return `conic-gradient(var(--mc-text-primary) 0 ${score}%, color-mix(in srgb, var(--mc-text-primary) 18%, transparent) ${score}% 100%)`;
  }

  typeLabel(type: WineType): string {
    return this.transloco.translate(WINE_TYPE_CONFIG[type].label);
  }

  reasonKey(reason: PairingReason): string {
    return `PAIRING.REASONS.${reason}`;
  }

  /** Raisons affichées : on ne répète pas la maturité, déjà en pastille. */
  reasonsOf(pairing: ScoredPairing): PairingReason[] {
    return pairing.reasons.filter((reason) => reason !== 'READY');
  }

  maturityKey(maturity: MaturityStatus): string | null {
    switch (maturity) {
      case 'ready':
        return 'PAIRING.MATURITY.READY';
      case 'young':
        return 'PAIRING.MATURITY.YOUNG';
      case 'past':
        return 'PAIRING.MATURITY.PAST';
      default:
        return null;
    }
  }

  // ── Actions ───────────────────────────────────────────────

  editDish(): void {
    const view = this.view;
    if (!view) return;
    void this.router.navigate(['/home/pairing'], {
      queryParams: { family: view.family, dish: view.dish?.id },
      replaceUrl: true,
    });
  }

  /** Ouvre la cave sur l'emplacement de la bouteille, avec la feuille « Sortir la bouteille ». */
  openInCave(wine: UserWine): void {
    const view = this.view;
    const placement = [...wine.placements].sort(comparePlacements)[0];
    if (!view || !wine.id || !placement) return;
    void this.router.navigate(['/cave'], {
      queryParams: { highlight: `${placement.row}-${placement.col}`, wine: wine.id, family: view.family, dish: view.dish?.id },
    });
  }

  toggleWishlist(wine: CatalogueWine): void {
    const next = new Set(this.wishlist);
    if (next.has(wine.id)) next.delete(wine.id);
    else next.add(wine.id);
    if (this.catalogueService.saveWishlist(next)) {
      this.wishlist = next;
    } else {
      void this.toastService.error(this.transloco.translate('PAIRING.EMPTY.WISHLIST_ERROR'));
    }
  }

  goToCatalogue(): void {
    void this.router.navigate(['/catalogue']);
  }

  /** Les fiches du catalogue n'indiquent pas si le vin est en cave : on le calcule ici. */
  private markInCave(catalogueWines: readonly CatalogueWine[], wines: readonly UserWine[]): CatalogueWine[] {
    const inCave = new Set(wines.map((wine) => `${wine.type}|${normalizeText(wine.name)}`));
    const fromCatalogue = new Set(wines.map((wine) => wine.wineCatalogueId).filter(Boolean));
    return catalogueWines.map((wine) => ({
      ...wine,
      inCave: fromCatalogue.has(wine.id) || inCave.has(`${wine.type}|${normalizeText(wine.name)}`),
    }));
  }
}
