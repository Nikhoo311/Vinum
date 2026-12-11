import { Injectable, NgZone, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { TranslocoService } from '@jsverse/transloco';
import { BehaviorSubject, EMPTY, catchError, combineLatest, concatMap, debounceTime, distinctUntilChanged, from, map } from 'rxjs';

import { environment } from '../../../environments/environment';
import { UserWine } from '../models/wine.model';
import { maturityKey, planMaturityNotifications } from '../utils/maturity.util';
import { AuthService } from './auth.service';
import { CaveService } from './cave.service';
import { PreferencesService } from './preferences.service';

/** Marque des notifications d'alerte de maturité. */
const MATURITY_KIND = 'maturity';
/** Alertes déjà ouvertes (carte du Dashboard ou notification), par utilisateur, sur cet appareil. */
const SEEN_KEY_PREFIX = 'maturity-seen-';

/**
 * Alertes de maturité : une notification locale par vin, le jour et le mois d'ajout, dans son année d'apogée
 * (ajouté le 03/10/2026, apogée 2028 → notification le 03/10/2028 à 10 h).
 *
 * Les notifications sont reprogrammées à chaque changement de la cave, de la langue ou du réglage,
 * ce qui garde l'agenda synchronisé (bouteille ajoutée, retirée, apogée modifiée, déconnexion…).
 * Un appui sur la notification ouvre la fiche du vin dans la cave. Réservé à l'application native ;
 * dans le navigateur, seule la carte « À noter » du Dashboard signale le vin (voir `seen$`).
 */
@Injectable({ providedIn: 'root' })
export class MaturityNotificationService {
  private readonly caveService = inject(CaveService);
  private readonly prefs = inject(PreferencesService);
  private readonly transloco = inject(TranslocoService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly zone = inject(NgZone);

  private started = false;
  private uid = '';
  private readonly seenSubject = new BehaviorSubject<ReadonlySet<string>>(new Set());
  /** Alertes déjà ouvertes : ces vins ne sont plus affichés sur le Dashboard. */
  readonly seen$ = this.seenSubject.asObservable();

  constructor() {
    this.auth.currentUser$.pipe(map((user) => user?.id ?? ''), distinctUntilChanged()).subscribe((uid) => {
      this.uid = uid;
      this.seenSubject.next(this.loadSeen(uid));
    });
  }

  /**
   * Ouvre la fiche d'un vin à son apogée dans la cave et le retire de la carte « À noter ».
   */
  openWine(wine: Pick<UserWine, 'id' | 'peakMaturityYear'>): void {
    if (!wine.id) return;
    this.markSeen(maturityKey(wine));
    void this.router.navigate(['/cave'], { queryParams: { open: wine.id } });
  }

  private markSeen(key: string): void {
    const next = new Set(this.seenSubject.value).add(key);
    this.seenSubject.next(next);
    if (!this.uid) return;
    try {
      localStorage.setItem(SEEN_KEY_PREFIX + this.uid, JSON.stringify([...next]));
    } catch (error) {
      console.error('Enregistrement des alertes de maturité vues impossible :', error);
    }
  }

  private loadSeen(uid: string): ReadonlySet<string> {
    if (!uid) return new Set();
    try {
      const raw: unknown = JSON.parse(localStorage.getItem(SEEN_KEY_PREFIX + uid) ?? '[]');
      return new Set(Array.isArray(raw) ? raw.filter((item): item is string => typeof item === 'string') : []);
    } catch {
      return new Set();
    }
  }

  /** À appeler une fois au démarrage. */
  start(): void {
    if (this.started || !environment.features.maturityAlerts || !Capacitor.isNativePlatform()) return;
    this.started = true;

    // Appui sur l'alerte : fiche du vin dans la cave.
    void LocalNotifications.addListener('localNotificationActionPerformed', ({ notification }) => {
      const extra = notification.extra as { kind?: string; wineId?: string } | undefined;
      if (!extra?.wineId || (extra.kind !== undefined && extra.kind !== MATURITY_KIND)) return;
      const wine = this.caveService.cave.find((candidate) => candidate.id === extra.wineId);
      this.zone.run(() => this.openWine(wine ?? { id: extra.wineId }));
    });

    combineLatest([
      this.caveService.wines$,
      this.prefs.preferences$.pipe(map((p) => p.notificationsEnabled), distinctUntilChanged()),
      this.prefs.preferences$.pipe(map((p) => p.language), distinctUntilChanged()),
    ])
      .pipe(
        debounceTime(500),
        concatMap(([wines, enabled]) =>
          from(this.sync(wines, enabled)).pipe(
            catchError((error) => {
              console.error('Programmation des alertes de maturité impossible.', error);
              return EMPTY;
            }),
          ),
        ),
      )
      .subscribe();
  }

  /** Demande l'autorisation d'afficher des notifications ; `true` si elle est accordée. */
  async requestPermission(): Promise<boolean> {
    if (!Capacitor.isNativePlatform()) return true;

    try {
      const current = await LocalNotifications.checkPermissions();
      if (current.display === 'granted') return true;
      return (await LocalNotifications.requestPermissions()).display === 'granted';
    } catch {
      return false;
    }
  }

  private async sync(wines: readonly UserWine[], enabled: boolean): Promise<void> {
    // On n'annule que les alertes de maturité : les rappels de notation et les notifications de
    // propositions ont leurs propres services. (Les anciennes alertes n'avaient que `wineId`.)
    const pending = await LocalNotifications.getPending();
    const ours = pending.notifications.filter((notification) => {
      const extra = notification.extra as { kind?: string; wineId?: string } | undefined;
      return extra?.kind === MATURITY_KIND || (!!extra?.wineId && extra.kind === undefined);
    });
    if (ours.length) {
      await LocalNotifications.cancel({ notifications: ours.map(({ id }) => ({ id })) });
    }

    if (!enabled) return;
    if ((await LocalNotifications.checkPermissions()).display !== 'granted') return;

    const planned = planMaturityNotifications(wines, new Date());
    if (!planned.length) return;

    await LocalNotifications.schedule({
      notifications: planned.map((item) => ({
        id: item.id,
        title: this.transloco.translate('NOTIFICATIONS.MATURITY.TITLE'),
        body: this.transloco.translate('NOTIFICATIONS.MATURITY.BODY', {
          name: item.wineName,
          vintage: item.vintage,
          year: item.at.getFullYear(),
        }),
        schedule: { at: item.at, allowWhileIdle: true },
        extra: { kind: MATURITY_KIND, wineId: item.wineId },
      })),
    });
  }
}
