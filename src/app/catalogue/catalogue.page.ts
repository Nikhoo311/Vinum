import { Component, DestroyRef, OnInit, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AlertController, InfiniteScrollCustomEvent, IonContent, IonicModule, NavController } from '@ionic/angular';
import { TranslocoModule, TranslocoService } from '@jsverse/transloco';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { combineLatest } from 'rxjs';

import { AddWineFormComponent } from '../components/add-wine-form/add-wine-form.component';
import { CatalogueSearchToolsComponent } from '../components/catalogue-search-tools/catalogue-search-tools.component';
import { CheckboxComponent } from '../components/checkbox/checkbox.component';
import { CustomModalComponent } from '../components/custom-modal/custom-modal.component';
import { SelectComponent, SelectOption } from '../components/select/select.component';
import { WineSheetModalComponent } from '../components/wine-sheet-modal/wine-sheet-modal.component';
import { createWineForm, emptyWineFormValue, wineDetailsFromForm } from '../core/forms/wine-form';
import {
  CatalogueProposal,
  CatalogueScope,
  CatalogueSort,
  CatalogueStatus,
  CatalogueWine,
  CatalogueWineData,
} from '../core/models/catalogue-wine.model';
import { UserWine } from '../core/models/wine.model';
import { AuthService } from '../core/services/auth.service';
import { CatalogueService } from '../core/services/catalogue.service';
import { CaveService } from '../core/services/cave.service';
import { ToastService } from '../core/services/toast.service';
import { WINE_TYPES, WINE_TYPE_CONFIG, WineType, FRENCH_WINE_REGIONS } from '../core/types/WineType';
import {
  ALL_REGIONS,
  CatalogueCriteria,
  FreeSlot,
  countActiveFilters,
  filterCatalogue,
  listRegions,
  pickFirstSlot,
  pickWishlisted,
  withCellarFlag,
  wishlistTotal,
} from '../core/utils/catalogue.util';
import { translateInAllLangs } from '../core/utils/i18n.util';
import { formatFoodPairing, withoutDefaultFoodPairing } from '../core/utils/wine.util';
import { defaultPairingFamilies } from '../core/utils/pairing.util';

/** Nombre de vins ajoutés à chaque défilement. */
const PAGE_SIZE = 6;

const SORT_OPTIONS: readonly { value: CatalogueSort; labelKey: string }[] = [
  { value: 'name', labelKey: 'CATALOGUE.SORT_NAME' },
  { value: 'price-asc', labelKey: 'CATALOGUE.SORT_PRICE_ASC' },
  { value: 'price-desc', labelKey: 'CATALOGUE.SORT_PRICE_DESC' },
  { value: 'vintage-desc', labelKey: 'CATALOGUE.SORT_VINTAGE_DESC' },
];

const STATUS_OPTIONS: readonly { value: CatalogueStatus; labelKey: string }[] = [
  { value: 'all', labelKey: 'CATALOGUE.STATUS_ALL' },
  { value: 'wishlist', labelKey: 'CATALOGUE.WISHLIST' },
  { value: 'cellar', labelKey: 'CATALOGUE.ALREADY_IN_CELLAR' },
];

/**
 * Catalogue de vins : recherche et filtres, liste de souhaits, mise en cave et création de fiches.
 * La liste affichée est recalculée à chaque changement d'un critère (voir {@link refresh}),
 * pas à chaque cycle de détection de changements.
 */
@Component({
  selector: 'app-catalogue',
  standalone: true,
  templateUrl: './catalogue.page.html',
  styleUrls: ['./catalogue.page.scss'],
  imports: [
    CommonModule,
    IonicModule,
    TranslocoModule,
    ReactiveFormsModule,
    AddWineFormComponent,
    CatalogueSearchToolsComponent,
    CheckboxComponent,
    CustomModalComponent,
    SelectComponent,
    WineSheetModalComponent,
  ],
})
export class CataloguePage implements OnInit {
  private readonly caveService = inject(CaveService);
  private readonly auth = inject(AuthService);
  private readonly catalogueService = inject(CatalogueService);
  private readonly toast = inject(ToastService);
  private readonly alertController = inject(AlertController);
  private readonly transloco = inject(TranslocoService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly navCtrl = inject(NavController);
  private readonly destroyRef = inject(DestroyRef);

  @ViewChild(IonContent) private content?: IonContent;

  readonly WINE_TYPES = WINE_TYPES;
  readonly WINE_TYPE_CONFIG = WINE_TYPE_CONFIG;
  readonly FRENCH_WINE_REGIONS = FRENCH_WINE_REGIONS;

  /** Formulaire partagé par la mise en cave, la création de fiche et la proposition. */
  readonly wineForm = createWineForm(inject(FormBuilder));

  // Critères
  scope: CatalogueScope = 'community';
  query = '';
  readonly selectedTypes = new Set<WineType>();
  regionControl = new FormControl(ALL_REGIONS, { nonNullable: true });
  status: CatalogueStatus = 'all';
  sortControl = new FormControl('name', { nonNullable: true });
  slotControl = new FormControl('', { nonNullable: true });

  // Données et résultats calculés
  communityWines: CatalogueWine[] = [];
  personalWines: CatalogueWine[] = [];
  userProposals: CatalogueProposal[] = [];
  wishlist = new Set<string>();
  filteredWines: CatalogueWine[] = [];
  displayedWines: CatalogueWine[] = [];
  wishlistWines: CatalogueWine[] = [];
  wishlistSum = 0;
  regionOptions: SelectOption[] = [];
  activeFilterCount = 0;
  visibleCount = PAGE_SIZE;

  // Modales
  filtersOpen = false;
  wishlistOpen = false;
  createOpen = false;
  proposalOpen = false;
  detailsWine: UserWine | null = null;
  addWine: CatalogueWine | null = null;
  addModalOpen = false;
  freeSlots: FreeSlot[] = [];
  proposeToCommunity = false;
  saving = false;
  deletingWineId: string | null = null;

  private userId = '';
  private caveWines: UserWine[] = [];
  private seenProposalUpdates = new Set<string>();
  /** Case touchée dans la cave (`?slot=B3`), proposée comme premier emplacement. */
  private requestedSlot: string | null = null;
  /** Arrivé depuis la cave (`?from=cave`) : on y retourne après la mise en cave. */
  private returnToCave = false;
  private leaveForCave = false;
  private allowAddClose = false;
  private pendingCloseConfirm: Promise<boolean> | null = null;

  ngOnInit(): void {
    combineLatest([
      this.caveService.wines$,
      this.catalogueService.communityWines$,
      this.catalogueService.personalWines$,
      this.auth.currentUser$,
      this.catalogueService.userProposals$,
    ])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([cave, community, personal, user, userProposals]) => {
        if ((user?.id ?? '') !== this.userId) {
          this.userId = user?.id ?? '';
          this.wishlist = this.catalogueService.loadWishlist();
          this.loadSeenProposalUpdates();
        }

        this.caveWines = cave;
        this.communityWines = community;
        this.personalWines = personal;
        this.userProposals = userProposals;
        this.refresh();
      });

    // Les libellés calculés (« Toutes les régions »…) dépendent de la langue.
    this.transloco.langChanges$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.refresh());

    // S'abonner aux changements des controls de filtre
    this.regionControl.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.refresh());
    this.sortControl.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.refresh());

    // La page est un onglet conservé : les paramètres peuvent arriver bien après `ngOnInit`.
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => this.applyParams(params));
  }

  ionViewWillEnter(): void {
    this.loadSeenProposalUpdates();
  }

  ionViewWillLeave(): void {
    this.requestedSlot = null;
    this.returnToCave = false;
  }

  // ── Libellés et listes pour le gabarit ────────────────────

  get sortOptions(): SelectOption[] {
    return SORT_OPTIONS.map(({ value, labelKey }) => ({ value, label: this.transloco.translate(labelKey) }));
  }

  get currentSortLabel(): string {
    const sortOption = SORT_OPTIONS.find(({ value }) => value === this.sortControl.value);
    return sortOption ? this.transloco.translate(sortOption.labelKey) : '';
  }

  get communityCount(): number {
    return this.communityWines.length;
  }

  get statusOptions(): SelectOption[] {
    return STATUS_OPTIONS.map(({ value, labelKey }) => ({ value, label: this.transloco.translate(labelKey) }));
  }

  get slotOptions(): SelectOption[] {
    return this.freeSlots.map(({ label }) => ({ value: label, label }));
  }

  get hasActiveCriteria(): boolean {
    return this.query.trim() !== '' || this.activeFilterCount > 0;
  }

  get hasMoreWines(): boolean {
    return this.visibleCount < this.filteredWines.length;
  }

  get isPersonalEmpty(): boolean {
    return this.scope === 'personal' && this.personalWines.length === 0;
  }

  get statusFilterLabelKey(): string {
    return this.status === 'wishlist' ? 'CATALOGUE.WISHLIST' : 'CATALOGUE.IN_CELLAR';
  }

  get isDetailsWishlisted(): boolean {
    return !!this.detailsWine?.id && this.wishlist.has(this.detailsWine.id);
  }

  get pendingUserProposalCount(): number {
    return this.userProposals.filter((proposal) => proposal.status === 'pending').length;
  }

  get unseenProposalUpdateCount(): number {
    return this.userProposals.filter((proposal) =>
      proposal.status !== 'pending' && !this.seenProposalUpdates.has(proposal.id)
    ).length;
  }

  isWishlisted(wineId: string): boolean {
    return this.wishlist.has(wineId);
  }

  typeColor(type: WineType): string {
    return WINE_TYPE_CONFIG[type].gradientColor === 'accent' ? `var(--wine-${type}-accent)` : `var(--wine-${type})`;
  }

  // ── Critères ──────────────────────────────────────────────

  setScope(scope: CatalogueScope): void {
    if (this.scope === scope) return;
    this.scope = scope;
    this.refresh();
  }

  goPersonal(): void {
    this.setScope('personal');
    void this.content?.scrollToTop(300);
  }

  onSearch(event: Event): void {
    this.query = (event as CustomEvent<{ value?: string | null }>).detail.value ?? '';
    this.refresh();
  }

  toggleType(type: WineType): void {
    if (!this.selectedTypes.delete(type)) this.selectedTypes.add(type);
    this.refresh();
  }

  updateStatus(value: string): void {
    this.status = value as CatalogueStatus;
    this.refresh();
  }

  /** Réinitialise les filtres, la recherche comprise. */
  resetFilters(): void {
    this.query = '';
    this.selectedTypes.clear();
    this.regionControl.setValue(ALL_REGIONS);
    this.status = 'all';
    this.sortControl.setValue('name');
    this.refresh();
  }

  loadMore(event: InfiniteScrollCustomEvent): void {
    this.visibleCount += PAGE_SIZE;
    this.displayedWines = this.filteredWines.slice(0, this.visibleCount);
    void event.target.complete();
  }

  // ── Liste de souhaits ─────────────────────────────────────

  toggleWishlist(wineId: string, event?: Event): void {
    event?.stopPropagation();
    if (!this.wishlist.delete(wineId)) this.wishlist.add(wineId);
    this.persistWishlist();
    this.refresh();
  }

  // ── Fiche détaillée ───────────────────────────────────────

  openDetails(wine: CatalogueWine): void {
    const owned = this.caveWines.find((item) => item.wineCatalogueId === wine.id);
    this.detailsWine = {
      id: wine.id,
      ownerId: this.userId,
      wineCatalogueId: wine.id,
      isCustom: this.personalWines.some((item) => item.id === wine.id),
      name: wine.name,
      domain: wine.domain,
      region: wine.region,
      vintage: Number(wine.vintage) || 0,
      type: wine.type,
      grapeVariety: wine.grapeVariety,
      unitPrice: wine.unitPrice,
      rating: wine.rating,
      peakMaturityYear: wine.peakMaturityYear,
      description: wine.description || owned?.description || '',
      pairingFamilies: wine.pairingFamilies?.length ? wine.pairingFamilies : (owned?.pairingFamilies ?? []),
      foodPairing: wine.foodPairing?.length ? wine.foodPairing : (owned?.foodPairing ?? []),
      placements: owned?.placements ?? [],
    };
  }

  closeDetails(): void {
    this.detailsWine = null;
  }

  toggleDetailsWishlist(): void {
    if (this.detailsWine?.id) this.toggleWishlist(this.detailsWine.id);
  }

  addDetailsToCave(): void {
    const wine = this.findWine(this.detailsWine?.id);
    if (wine) this.openAdd(wine);
  }

  // ── Mise en cave ──────────────────────────────────────────

  openAdd(wine: CatalogueWine, event?: Event): void {
    event?.stopPropagation();
    this.detailsWine = null;
    this.wishlistOpen = false;

    this.freeSlots = this.catalogueService.freeSlots;
    const firstSlot = pickFirstSlot(this.freeSlots, this.requestedSlot);
    this.slotControl.setValue(firstSlot.label);
    if (firstSlot.taken && firstSlot.label) {
      void this.toast.warning(this.transloco.translate('CATALOGUE.SLOT_TAKEN', { slot: this.requestedSlot, next: firstSlot.label }));
    }

    // Familles de la fiche (sinon celles du type) ; patchées après `type`, qui pré-coche celles du type.
    const pairingFamilies = wine.pairingFamilies?.length ? wine.pairingFamilies : defaultPairingFamilies(wine.type);
    const foodPairing = formatFoodPairing(withoutDefaultFoodPairing(wine.foodPairing ?? [], translateInAllLangs(this.transloco)));
    this.resetForm();
    this.wineForm.patchValue({
      type: wine.type,
      pairingFamilies,
      name: wine.name,
      domain: wine.domain,
      region: wine.region,
      vintage: Number(wine.vintage) || new Date().getFullYear(),
      grapeVariety: wine.grapeVariety,
      unitPrice: wine.unitPrice,
      description: wine.description ?? '',
      peakMaturityYear: wine.peakMaturityYear ?? null,
      rating: wine.rating ?? null,
      foodPairing,
    });
    this.wineForm.controls.quantity.setValidators([
      Validators.required,
      Validators.min(1),
      Validators.max(Math.max(1, this.freeSlots.length)),
    ]);
    this.wineForm.controls.quantity.updateValueAndValidity();
    // Seules les modifications de l'utilisateur doivent déclencher la confirmation de fermeture.
    this.wineForm.markAsPristine();
    this.slotControl.markAsPristine();
    this.allowAddClose = false;
    this.addWine = wine;
    this.addModalOpen = true;
  }

  async submitAdd(): Promise<void> {
    const wine = this.addWine;
    if (!wine || this.saving) return;
    if (this.wineForm.invalid) {
      this.wineForm.markAllAsTouched();
      return;
    }

    this.saving = true;
    try {
      await this.catalogueService.addToCave(
        wine,
        this.formData(),
        Number(this.wineForm.getRawValue().quantity),
        this.slotControl.value || '',
        this.personalWines.some((item) => item.id === wine.id)
      );
      if (this.wishlist.delete(wine.id)) this.persistWishlist();
      // Le retour à la cave part dans closeAddModal(), une fois la modale réellement fermée.
      this.leaveForCave = this.returnToCave;
      this.returnToCave = false;
      this.requestedSlot = null;
      this.allowAddClose = true;
      this.addModalOpen = false;
      this.refresh();
      void this.toast.success(this.transloco.translate('CATALOGUE.ADD_SUCCESS'));
    } catch (error) {
      console.error('Mise en cave impossible :', error);
      void this.toast.error(this.transloco.translate('CATALOGUE.ADD_ERROR'));
    } finally {
      this.saving = false;
    }
  }

  /** Garde de la modale « Mettre en cave » : confirme avant d'abandonner une saisie modifiée. */
  readonly confirmAddClose = (): Promise<boolean> => {
    if (this.allowAddClose) return Promise.resolve(true);
    if (this.saving) return Promise.resolve(false);
    if (!this.wineForm.dirty && !this.slotControl.dirty) return Promise.resolve(true);
    // Deux appuis rapprochés ne doivent pas empiler deux alertes.
    this.pendingCloseConfirm ??= this.askDiscardAdd().finally(() => (this.pendingCloseConfirm = null));
    return this.pendingCloseConfirm;
  };

  closeAddModal(): void {
    this.addModalOpen = false;
    this.addWine = null;
    // La garde reste levée : Ionic peut encore l'interroger après la fermeture. openAdd() la réarme.
    if (this.leaveForCave) {
      this.leaveForCave = false;
      void this.navCtrl.navigateBack('/cave');
    }
  }

  // ── Fiches personnelles et propositions ───────────────────

  async confirmDeleteWine(wine: CatalogueWine): Promise<void> {
    if (this.deletingWineId || !this.userId) return;
    const ownerId = this.userId;
    this.deletingWineId = wine.id;

    try {
      const alert = await this.alertController.create({
        cssClass: 'delete-alert',
        mode: 'ios',
        header: this.transloco.translate('CATALOGUE.DELETE_TITLE'),
        message: this.transloco.translate('CATALOGUE.DELETE_CONFIRM'),
        buttons: [
          { text: this.transloco.translate('COMMON.CANCEL'), role: 'cancel' },
          { text: this.transloco.translate('CATALOGUE.DELETE'), role: 'destructive' },
        ],
      });
      await alert.present();
      const { role } = await alert.onDidDismiss();
      if (role !== 'destructive' || this.auth.currentUser?.id !== ownerId) return;

      await this.catalogueService.deletePersonalWine(wine.id);
      if (this.auth.currentUser?.id === ownerId) {
        if (!this.communityWines.some((item) => item.id === wine.id) && this.wishlist.delete(wine.id)) {
          this.persistWishlist();
        }
        this.refresh();
        void this.toast.success(this.transloco.translate('CATALOGUE.DELETE_SUCCESS'));
      }
    } catch (error) {
      console.error('Suppression de la fiche impossible :', error);
      void this.toast.error(this.transloco.translate('CATALOGUE.DELETE_ERROR'));
    } finally {
      this.deletingWineId = null;
    }
  }

  openCreate(): void {
    this.resetForm();
    this.createOpen = true;
  }

  openProposal(): void {
    this.resetForm();
    this.proposalOpen = true;
  }

  async createWine(): Promise<void> {
    if (this.saving) return;
    if (!this.userId || this.wineForm.invalid) {
      this.wineForm.markAllAsTouched();
      return;
    }

    this.saving = true;
    try {
      await this.catalogueService.createPersonalWine(this.formData(), this.proposeToCommunity);
      this.createOpen = false;
      void this.toast.success(this.transloco.translate('CATALOGUE.CREATE_SUCCESS'));
    } catch (error) {
      console.error('Création de la fiche impossible :', error);
      void this.toast.error(this.transloco.translate('CATALOGUE.CREATE_ERROR'));
    } finally {
      this.saving = false;
    }
  }

  async submitProposal(): Promise<void> {
    if (this.saving) return;
    if (!this.userId || this.wineForm.invalid) {
      this.wineForm.markAllAsTouched();
      return;
    }

    this.saving = true;
    try {
      await this.catalogueService.submitProposal(this.formData());
      this.proposalOpen = false;
      void this.toast.success(this.transloco.translate('CATALOGUE.PROPOSAL_SUCCESS'));
    } catch (error) {
      console.error("Envoi de la proposition impossible :", error);
      void this.toast.error(this.transloco.translate('CATALOGUE.PROPOSAL_ERROR'));
    } finally {
      this.saving = false;
    }
  }

  // ── Internes ──────────────────────────────────────────────

  /** Applique `?scope=&slot=&from=` puis les retire de l'adresse pour ne pas les rejouer. */
  private applyParams(params: ParamMap): void {
    const scope = params.get('scope');
    const slot = params.get('slot');
    const from = params.get('from');
    if (scope === null && slot === null && from === null) return;

    if (scope === 'community' || scope === 'personal') {
      this.setScope(scope);
      void this.content?.scrollToTop(0);
    }
    this.requestedSlot = slot && /^[A-Z]+[1-9]\d*$/.test(slot) ? slot : null;
    this.returnToCave = from === 'cave';
    void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
  }

  private async askDiscardAdd(): Promise<boolean> {
    const alert = await this.alertController.create({
      cssClass: 'discard-add-alert',
      mode: 'ios',
      header: this.transloco.translate('CATALOGUE.ADD_CLOSE.TITLE'),
      message: this.transloco.translate('CATALOGUE.ADD_CLOSE.MESSAGE', {
        name: this.wineForm.controls.name.value?.trim() || (this.addWine?.name ?? ''),
      }),
      buttons: [
        { text: this.transloco.translate('CATALOGUE.ADD_CLOSE.CONTINUE'), role: 'cancel' },
        { text: this.transloco.translate('CATALOGUE.ADD_CLOSE.DISCARD'), role: 'destructive' },
      ],
    });
    await alert.present();
    const { role } = await alert.onDidDismiss();
    const discard = role === 'destructive';
    // Ionic repasse par la garde pendant la fermeture : elle ne doit pas redemander.
    if (discard) this.allowAddClose = true;
    return discard;
  }

  openMyProposals(): void {
    void this.router.navigate(['/catalogue/my-proposals']);
  }

  closeProposalForm(): void {
    this.proposalOpen = false;
  }

  private loadSeenProposalUpdates(): void {
    this.seenProposalUpdates = new Set();
    if (!this.userId) return;
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(`catalogue-proposal-seen-${this.userId}`) ?? '[]');
      if (Array.isArray(saved)) {
        this.seenProposalUpdates = new Set(saved.filter((id): id is string => typeof id === 'string'));
      }
    } catch {
      this.seenProposalUpdates = new Set();
    }
  }

  private get allWines(): CatalogueWine[] {
    return [...this.communityWines, ...this.personalWines];
  }

  private findWine(id: string | undefined): CatalogueWine | undefined {
    return id ? this.allWines.find((wine) => wine.id === id) : undefined;
  }

  private get criteria(): CatalogueCriteria {
    return { query: this.query, types: this.selectedTypes, region: this.regionControl.value, status: this.status, sort: this.sortControl.value as CatalogueSort };
  }

  /** Recalcule tout ce que le gabarit affiche ; à appeler après chaque changement de critère ou de donnée. */
  private refresh(): void {
    const source = this.scope === 'community' ? this.communityWines : this.personalWines;

    this.filteredWines = filterCatalogue(source, this.criteria, this.wishlist, this.caveWines);
    this.visibleCount = PAGE_SIZE;
    this.displayedWines = this.filteredWines.slice(0, this.visibleCount);
    this.activeFilterCount = countActiveFilters(this.criteria);

    this.wishlistWines = withCellarFlag(pickWishlisted(this.allWines, this.wishlist), this.caveWines);
    this.wishlistSum = wishlistTotal(this.wishlistWines);

    this.regionOptions = [
      { value: ALL_REGIONS, label: this.transloco.translate('CATALOGUE.ALL_REGIONS') },
      ...FRENCH_WINE_REGIONS.map((region) => ({ value: region, label: region })),
    ];
  }

  private persistWishlist(): void {
    if (!this.catalogueService.saveWishlist(this.wishlist)) {
      void this.toast.error(this.transloco.translate('CATALOGUE.WISHLIST_SAVE_ERROR'));
    }
  }

  private resetForm(): void {
    this.proposeToCommunity = false;
    this.wineForm.controls.quantity.setValidators([Validators.required, Validators.min(1)]);
    this.wineForm.reset(emptyWineFormValue());
  }

  private formData(): CatalogueWineData {
    const details = wineDetailsFromForm(this.wineForm.getRawValue());
    return { ...details, grapeVariety: details.grapeVariety ?? '' };
  }
}
