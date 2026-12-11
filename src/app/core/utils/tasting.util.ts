import { Tasting } from '../models/tasting.model';
import { isDishFamily } from '../types/DishFamily';
import { isWineType } from '../types/WineType';
import { notificationIdFor } from './maturity.util';

/** Heure du rappel de notation, le lendemain de l'ouverture. */
export const TASTING_REMINDER_HOUR = 20;
/** Une dégustation non notée reste proposée sur le Dashboard pendant ce nombre de jours. */
export const TASTING_TO_RATE_DAYS = 7;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Convertit un document Firestore en `Tasting` ; `null` s'il est inexploitable. */
export function normalizeTasting(raw: unknown): Tasting | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const data = raw as Record<string, unknown>;
  if (
    typeof data['id'] !== 'string' ||
    typeof data['wineId'] !== 'string' ||
    typeof data['name'] !== 'string' ||
    !isWineType(data['type']) ||
    typeof data['openedAt'] !== 'string' ||
    Number.isNaN(Date.parse(data['openedAt']))
  ) {
    return null;
  }
  const rating = data['rating'];
  return {
    id: data['id'],
    wineId: data['wineId'],
    name: data['name'],
    type: data['type'],
    vintage: typeof data['vintage'] === 'number' && Number.isFinite(data['vintage']) ? data['vintage'] : 0,
    region: typeof data['region'] === 'string' ? data['region'] : '',
    openedAt: data['openedAt'],
    ...(typeof rating === 'number' && Number.isFinite(rating) && rating >= 0 && rating <= 5 ? { rating } : {}),
    ...(typeof data['ratedAt'] === 'string' ? { ratedAt: data['ratedAt'] } : {}),
    ...(typeof data['remindAt'] === 'string' && !Number.isNaN(Date.parse(data['remindAt'])) ? { remindAt: data['remindAt'] } : {}),
    ...(isDishFamily(data['family']) ? { family: data['family'] } : {}),
    ...(typeof data['dishId'] === 'string' ? { dishId: data['dishId'] } : {}),
  };
}

export interface TastingRating {
  /** Moyenne arrondie au dixième ; 0 sans aucune bouteille notée. */
  average: number;
  /** Nombre de bouteilles retirées et notées prises en compte. */
  count: number;
}

/** Note moyenne du Dashboard : moyenne des notes des bouteilles retirées de la cave (historique). */
export function averageTastingRating(tastings: readonly Tasting[]): TastingRating {
  const ratings = tastings.map((tasting) => tasting.rating).filter((rating): rating is number => typeof rating === 'number');
  if (!ratings.length) return { average: 0, count: 0 };
  const sum = ratings.reduce((total, rating) => total + rating, 0);
  return { average: Math.round((sum / ratings.length) * 10) / 10, count: ratings.length };
}

/** La notation a été reportée (« Plus tard ») et l'heure du rappel n'est pas encore arrivée. */
export function isSnoozed(tasting: Tasting, now: Date): boolean {
  return !!tasting.remindAt && Date.parse(tasting.remindAt) > now.getTime();
}

/**
 * Dégustations encore à noter (ouvertes depuis moins d'une semaine), les plus récentes d'abord.
 * Une notation reportée réapparaît à l'heure de son rappel.
 */
export function tastingsToRate(tastings: readonly Tasting[], now: Date, maxDays = TASTING_TO_RATE_DAYS): Tasting[] {
  const limit = now.getTime() - maxDays * DAY_MS;
  return tastings
    .filter((tasting) => typeof tasting.rating !== 'number' && !isSnoozed(tasting, now) && Date.parse(tasting.openedAt) >= limit)
    .sort((a, b) => b.openedAt.localeCompare(a.openedAt));
}

/** Rappel de notation : le lendemain de l'ouverture, à 20 h (heure locale). */
export function reminderDate(openedAt: string): Date {
  const opened = new Date(openedAt);
  return new Date(opened.getFullYear(), opened.getMonth(), opened.getDate() + 1, TASTING_REMINDER_HOUR);
}

/**
 * Dégustations devenues inutiles, à supprimer : jamais notées, sorties de la carte « À noter »
 * (ouvertes il y a plus de `maxDays` jours) et sans rappel encore à venir. Elles ne comptent
 * dans aucune moyenne et n'ont plus de rappel.
 */
export function staleTastings(tastings: readonly Tasting[], now: Date, maxDays = TASTING_TO_RATE_DAYS): Tasting[] {
  const limit = now.getTime() - maxDays * DAY_MS;
  return tastings.filter(
    (tasting) => typeof tasting.rating !== 'number' && Date.parse(tasting.openedAt) < limit && !isSnoozed(tasting, now),
  );
}

/**
 * Heure du rappel après « Plus tard » : ce soir à 20 h, ou demain à 20 h s'il reste moins
 * d'une heure avant (ou si 20 h est passé).
 */
export function snoozeUntil(now: Date): Date {
  const tonight = new Date(now.getFullYear(), now.getMonth(), now.getDate(), TASTING_REMINDER_HOUR);
  if (tonight.getTime() - now.getTime() >= HOUR_MS) return tonight;
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, TASTING_REMINDER_HOUR);
}

/**
 * Rappels à programmer : dégustations non notées dont l'heure de rappel n'est pas passée
 * (le lendemain de l'ouverture à 20 h, ou l'heure choisie par « Plus tard »).
 */
export function planTastingReminders(tastings: readonly Tasting[], now: Date): { tasting: Tasting; at: Date }[] {
  return tastings
    .filter((tasting) => typeof tasting.rating !== 'number')
    .map((tasting) => ({ tasting, at: tasting.remindAt ? new Date(tasting.remindAt) : reminderDate(tasting.openedAt) }))
    .filter((reminder) => reminder.at.getTime() > now.getTime());
}

/** Identifiant de notification d'un rappel (distinct de celui des alertes de maturité du même vin). */
export function reminderIdFor(tastingId: string): number {
  return notificationIdFor(`tasting:${tastingId}`);
}

/** Nombre de jours calendaires entre l'ouverture et maintenant (0 = aujourd'hui). */
export function daysSinceOpening(openedAt: string, now: Date): number {
  const opened = new Date(openedAt);
  const start = new Date(opened.getFullYear(), opened.getMonth(), opened.getDate()).getTime();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.max(0, Math.round((today - start) / DAY_MS));
}
