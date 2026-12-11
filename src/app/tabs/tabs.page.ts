import { CommonModule } from '@angular/common';
import { AfterViewInit, Component, ElementRef, OnDestroy, ViewChild, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Gesture, GestureController, IonTabs, IonicModule, NavController } from '@ionic/angular';
import type { GestureDetail } from '@ionic/core';
import { TranslocoModule } from '@jsverse/transloco';

import { CatalogueService } from '../core/services/catalogue.service';
import { environment } from '../../environments/environment';

/** Ordre des onglets, utilisé pour le balayage horizontal. */
const TAB_ORDER = ['home', 'cave', ...(environment.features.catalogue ? ['catalogue'] : []), 'settings'];

const SWIPE_DISTANCE_THRESHOLD = 50;
const SWIPE_VELOCITY_THRESHOLD = 0.2;

/** Durée de l'animation d'entrée d'un onglet (doit correspondre à `global.scss`). */
const TAB_ENTER_DURATION_MS = 260;
const TAB_ENTER_CLASSES = ['tab-enter-forward', 'tab-enter-back', 'tab-enter-fade'];

@Component({
  selector: 'app-tabs',
  templateUrl: './tabs.page.html',
  styleUrls: ['./tabs.page.scss'],
  standalone: true,
  imports: [CommonModule, IonicModule, TranslocoModule],
})
export class TabsPage implements AfterViewInit, OnDestroy {
  @ViewChild(IonTabs, { read: ElementRef }) tabsRef!: ElementRef<HTMLElement>;
  @ViewChild(IonTabs) tabs!: IonTabs;

  readonly features = environment.features;

  private readonly catalogueService = inject(CatalogueService);
  private readonly gestureCtrl = inject(GestureController);
  private readonly navCtrl = inject(NavController);
  private readonly router = inject(Router);
  readonly isCatalogueAdmin$ = this.catalogueService.isAdmin$;
  readonly unseenProposalCount$ = this.catalogueService.unseenAdminProposalCount$;
  private gesture?: Gesture;
  private currentTab?: string;
  private tabEnterTimer?: ReturnType<typeof setTimeout>;

  ngAfterViewInit(): void {
    this.gesture = this.gestureCtrl.create({
      el: this.tabsRef.nativeElement,
      gestureName: 'swipe-tabs',
      threshold: 5,
      onEnd: (event) => void this.handleSwipeEnd(event),
    });
    this.gesture.enable();
  }

  /**
   * Un appui sur un onglet mène toujours à sa page racine (`/home`, `/cave`…), et non à la dernière
   * page visitée dans cet onglet comme le fait Ionic par défaut. L'événement est arrêté ici, avant
   * qu'`ion-tabs` ne le traite.
   */
  goToTabRoot(event: Event): void {
    event.stopPropagation();
    const tab = (event as CustomEvent<{ tab: string }>).detail?.tab;
    if (!tab) return;
    const rootUrl = `/${tab}`;
    if (this.router.url.split(/[?#]/)[0] === rootUrl) return;
    // Dans le même onglet : retour animé vers la racine ; vers un autre onglet : l'animation d'onglet suffit.
    const sameTab = this.currentTab === tab;
    void this.navCtrl.navigateRoot(rootUrl, sameTab ? { animated: true, animationDirection: 'back' } : { animated: false });
  }

  ngOnDestroy(): void {
    this.gesture?.destroy();
    clearTimeout(this.tabEnterTimer);
  }

  /**
   * Ionic change d'onglet sans aucune animation. On pose une classe sur `ion-tabs` juste avant
   * l'affichage de la page entrante : l'animation CSS (`global.scss`) la fait glisser depuis la
   * droite ou la gauche selon l'ordre des onglets, ou simplement apparaître au premier affichage.
   */
  onTabsWillChange({ tab }: { tab: string }): void {
    const from = TAB_ORDER.indexOf(this.currentTab ?? '');
    const to = TAB_ORDER.indexOf(tab);
    this.currentTab = tab;

    const el = this.tabsRef?.nativeElement;
    if (!el) return;
    clearTimeout(this.tabEnterTimer);
    el.classList.remove(...TAB_ENTER_CLASSES);
    if (from === to) return;
    const direction = from === -1 || to === -1 ? 'fade' : to > from ? 'forward' : 'back';
    el.classList.add(`tab-enter-${direction}`);
  }

  /** Retire la classe une fois l'animation jouée, pour ne pas toucher aux pages empilées ensuite. */
  onTabsDidChange(): void {
    clearTimeout(this.tabEnterTimer);
    this.tabEnterTimer = setTimeout(
      () => this.tabsRef?.nativeElement.classList.remove(...TAB_ENTER_CLASSES),
      TAB_ENTER_DURATION_MS + 50,
    );
  }

  private async handleSwipeEnd(event: GestureDetail): Promise<void> {
    if (
      Math.abs(event.deltaX) < SWIPE_DISTANCE_THRESHOLD ||
      Math.abs(event.velocityX) < SWIPE_VELOCITY_THRESHOLD
    ) {
      return;
    }

    const currentIndex = TAB_ORDER.indexOf((await this.tabs.getSelected()) ?? '');
    if (currentIndex === -1) return;

    const nextIndex = currentIndex + (event.deltaX < 0 ? 1 : -1);
    const nextTab = TAB_ORDER[nextIndex];
    if (nextTab) this.tabs.select(nextTab);
  }
}
