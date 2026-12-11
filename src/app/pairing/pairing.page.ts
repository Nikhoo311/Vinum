import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { IonicModule } from '@ionic/angular';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';

import { TopbarBackButtonComponent } from '../components/topbar-back-button/topbar-back-button.component';
import { CaveService } from '../core/services/cave.service';
import { PairingService } from '../core/services/pairing.service';
import {
  DISHES,
  DISH_FAMILIES,
  DISH_FAMILY_ICONS,
  DishFamily,
  DishSuggestion,
  PREPARATIONS,
  Preparation,
  dishFamilyLabelKey,
  dishLabelKey,
  findDish,
  isDishFamily,
  preparationLabelKey,
} from '../core/types/DishFamily';
import { countMatches, searchDishes } from '../core/utils/pairing.util';

/** Nombre de suggestions affichées sous la recherche. */
const MAX_SUGGESTIONS = 6;

/** Accord mets-vin, étape 1 : choisir le plat (recherche, famille, préparation). */
@Component({
  selector: 'app-pairing',
  standalone: true,
  templateUrl: './pairing.page.html',
  styleUrls: ['./pairing.page.scss'],
  imports: [CommonModule, IonicModule, TranslocoModule, TopbarBackButtonComponent],
})
export class PairingPage {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly transloco = inject(TranslocoService);
  private readonly caveService = inject(CaveService);
  private readonly pairingService = inject(PairingService);

  readonly families = DISH_FAMILIES.map((id) => ({ id, labelKey: dishFamilyLabelKey(id), icon: DISH_FAMILY_ICONS[id] }));
  readonly preparations = PREPARATIONS.map((id) => ({ id, labelKey: preparationLabelKey(id) }));
  readonly dishLabelKey = dishLabelKey;
  readonly familyLabelKey = dishFamilyLabelKey;

  family: DishFamily | null = null;
  preparation: Preparation | null = null;
  dishId: string | null = null;
  query = '';
  suggestions: DishSuggestion[] = [];
  recents: DishSuggestion[] = [];

  ionViewWillEnter(): void {
    this.pairingService.markDiscovered();
    this.recents = this.pairingService
      .loadRecentDishes()
      .map((id) => findDish(id))
      .filter((dish): dish is DishSuggestion => !!dish);

    const params = this.route.snapshot.queryParamMap;
    const dish = findDish(params.get('dish'));
    if (dish) {
      this.pickDish(dish);
    } else if (isDishFamily(params.get('family'))) {
      this.family = params.get('family') as DishFamily;
    }
  }

  /** Nombre de vins de la cave qui s'accordent avec le choix en cours. */
  get matchCount(): number {
    if (!this.family) return 0;
    return countMatches(this.caveService.cave, { family: this.family, preparation: this.preparation }, this.pairingService.context());
  }

  onQuery(value: string): void {
    this.query = value;
    if (this.dishId && value !== this.dishLabel(this.dishId)) this.dishId = null;
    this.suggestions = searchDishes(value, DISHES, (dish) => this.dishLabel(dish.id), MAX_SUGGESTIONS).filter(
      (dish) => dish.id !== this.dishId,
    );
  }

  clearQuery(): void {
    this.onQuery('');
  }

  pickDish(dish: DishSuggestion): void {
    this.family = dish.family;
    this.preparation = dish.preparation ?? null;
    this.dishId = dish.id;
    this.query = this.dishLabel(dish.id);
    this.suggestions = [];
  }

  pickFamily(family: DishFamily): void {
    if (this.family === family) {
      this.family = null;
    } else {
      this.family = family;
    }
    // Une famille choisie à la main remplace le plat saisi.
    if (this.dishId) {
      this.dishId = null;
      this.query = '';
    }
  }

  togglePreparation(preparation: Preparation): void {
    this.preparation = this.preparation === preparation ? null : preparation;
  }

  showResults(): void {
    if (!this.family) return;
    if (this.dishId) this.pairingService.rememberDish(this.dishId);
    void this.router.navigate(['/home/pairing/results'], {
      queryParams: { family: this.family, prep: this.preparation ?? undefined, dish: this.dishId ?? undefined },
    });
  }

  private dishLabel(dishId: string): string {
    return this.transloco.translate(dishLabelKey(dishId));
  }
}
