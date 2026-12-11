import { Injectable, NgZone, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { TranslocoService } from '@jsverse/transloco';
import { EMPTY, catchError, combineLatest, concatMap, debounceTime, distinctUntilChanged, from, map } from 'rxjs';

import { environment } from '../../../environments/environment';
import { Tasting } from '../models/tasting.model';
import { planTastingReminders, reminderIdFor } from '../utils/tasting.util';
import { PreferencesService } from './preferences.service';
import { TastingService } from './tasting.service';

/** Marque des notifications de rappel (les autres services ne les annulent pas). */
export const TASTING_REMINDER_KIND = 'tasting';

/**
 * Rappel de notation : une notification locale le lendemain de l'ouverture, à 20 h, pour chaque
 * bouteille ouverte sans être notée. Un appui sur la notification ouvre la notation sur le Dashboard.
 * Les rappels sont reprogrammés à chaque changement des dégustations, de la langue ou du réglage
 * « Notifications ». Réservé à l'application native ; sans effet dans le navigateur.
 */
@Injectable({ providedIn: 'root' })
export class TastingReminderService {
  private readonly tastingService = inject(TastingService);
  private readonly prefs = inject(PreferencesService);
  private readonly transloco = inject(TranslocoService);
  private readonly router = inject(Router);
  private readonly zone = inject(NgZone);

  private started = false;

  /** À appeler une fois au démarrage. */
  start(): void {
    if (this.started || !environment.features.pairing || !Capacitor.isNativePlatform()) return;
    this.started = true;

    void LocalNotifications.addListener('localNotificationActionPerformed', ({ notification }) => {
      const extra = notification.extra as { kind?: string; tastingId?: string } | undefined;
      if (extra?.kind !== TASTING_REMINDER_KIND || !extra.tastingId) return;
      this.zone.run(() => void this.router.navigate(['/home'], { queryParams: { rate: extra.tastingId } }));
    });

    combineLatest([
      this.tastingService.tastings$,
      this.prefs.preferences$.pipe(map((p) => p.notificationsEnabled), distinctUntilChanged()),
      this.prefs.preferences$.pipe(map((p) => p.language), distinctUntilChanged()),
    ])
      .pipe(
        debounceTime(500),
        concatMap(([tastings, enabled]) =>
          from(this.sync(tastings, enabled)).pipe(
            catchError((error) => {
              console.error('Programmation des rappels de notation impossible.', error);
              return EMPTY;
            }),
          ),
        ),
      )
      .subscribe();
  }

  /**
   * Demande l'autorisation des notifications au moment où un rappel devient utile (bouteille ouverte
   * sans note), si le réglage « Notifications » est activé.
   */
  async ensurePermission(): Promise<void> {
    if (!Capacitor.isNativePlatform() || !this.prefs.current.notificationsEnabled) return;
    try {
      if ((await LocalNotifications.checkPermissions()).display !== 'granted') await LocalNotifications.requestPermissions();
    } catch {
      // Refus ou plateforme sans notifications : la carte « À noter » du Dashboard reste disponible.
    }
  }

  /**
   * Retire de la barre de notifications le rappel déjà affiché d'une dégustation (notée ou
   * reportée) : il ne doit pas rester visible sur le téléphone.
   */
  async dismissDelivered(tastingId: string): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    try {
      const { notifications } = await LocalNotifications.getDeliveredNotifications();
      const delivered = notifications.filter((notification) => {
        const extra = notification.extra as { kind?: string; tastingId?: string } | undefined;
        return notification.id === reminderIdFor(tastingId) || (extra?.kind === TASTING_REMINDER_KIND && extra.tastingId === tastingId);
      });
      if (delivered.length) await LocalNotifications.removeDeliveredNotifications({ notifications: delivered });
    } catch (error) {
      console.error('Suppression du rappel affiché impossible :', error);
    }
  }

  private async sync(tastings: readonly Tasting[], enabled: boolean): Promise<void> {
    const pending = await LocalNotifications.getPending();
    const ours = pending.notifications.filter(
      (notification) => (notification.extra as { kind?: string } | undefined)?.kind === TASTING_REMINDER_KIND,
    );
    if (ours.length) await LocalNotifications.cancel({ notifications: ours.map(({ id }) => ({ id })) });

    if (!enabled) return;
    if ((await LocalNotifications.checkPermissions()).display !== 'granted') return;

    const planned = planTastingReminders(tastings, new Date());
    if (!planned.length) return;

    await LocalNotifications.schedule({
      notifications: planned.map(({ tasting, at }) => ({
        id: reminderIdFor(tasting.id),
        title: this.transloco.translate('NOTIFICATIONS.TASTING.TITLE'),
        body: this.transloco.translate(tasting.remindAt ? 'NOTIFICATIONS.TASTING.BODY_LATER' : 'NOTIFICATIONS.TASTING.BODY', {
          name: tasting.name,
        }),
        schedule: { at, allowWhileIdle: true },
        extra: { kind: TASTING_REMINDER_KIND, tastingId: tasting.id },
      })),
    });
  }
}
