import { UserWine } from '../models/wine.model';

/** Heure locale d'envoi des alertes de maturité. */
export const MATURITY_NOTIFICATION_HOUR = 10;

/** iOS plafonne à 64 notifications programmées ; on garde une marge. */
export const MAX_SCHEDULED_NOTIFICATIONS = 60;

export interface MaturityNotification {
  /** Identifiant numérique stable, dérivé de l'identifiant du vin. */
  id: number;
  wineId: string;
  wineName: string;
  vintage: number;
  at: Date;
}

/**
 * Date de l'alerte : le jour et le mois d'ajout du vin, dans l'année d'apogée
 * (ajouté le 03/10/2026, apogée 2028 → alerte le 03/10/2028).
 * Sans date d'ajout exploitable (anciennes fiches), l'alerte tombe le 1er janvier de l'année d'apogée.
 * Un ajout un 29 février est ramené au 28 les années non bissextiles.
 */
export function maturityDate(addedAt: string | undefined, peakYear: number): Date {
  const added = addedAt ? new Date(addedAt) : null;
  if (!added || Number.isNaN(added.getTime())) {
    return new Date(peakYear, 0, 1, MATURITY_NOTIFICATION_HOUR);
  }

  const month = added.getMonth();
  const date = new Date(peakYear, month, added.getDate(), MATURITY_NOTIFICATION_HOUR);
  if (date.getMonth() !== month) date.setDate(0); // 29 février → dernier jour de février
  return date;
}

/** Entier positif sur 31 bits, stable pour un même identifiant (exigé par les notifications locales). */
export function notificationIdFor(wineId: string): number {
  let hash = 0;
  for (let i = 0; i < wineId.length; i++) {
    hash = (Math.imul(hash, 31) + wineId.charCodeAt(i)) | 0;
  }
  return (hash & 0x7fffffff) || 1;
}

/**
 * Alertes à programmer : un vin qui a encore des bouteilles, une année d'apogée valide,
 * et une date d'alerte dans le futur. Les plus proches d'abord, plafonnées.
 */
export function planMaturityNotifications(wines: readonly UserWine[], now: Date): MaturityNotification[] {
  const planned: MaturityNotification[] = [];

  for (const wine of wines) {
    const peak = wine.peakMaturityYear;
    if (!wine.id || !Number.isInteger(peak) || (wine.placements?.length ?? 0) === 0) continue;

    const at = maturityDate(wine.addedAt, peak as number);
    if (at.getTime() <= now.getTime()) continue;

    planned.push({ id: notificationIdFor(wine.id), wineId: wine.id, wineName: wine.name, vintage: wine.vintage, at });
  }

  return planned.sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, MAX_SCHEDULED_NOTIFICATIONS);
}

/** Un vin arrivé à son apogée reste dans la carte « À noter » du Dashboard pendant ce nombre de jours. */
export const MATURITY_CARD_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Clé « vue » d'une alerte : changer l'année d'apogée fait réapparaître le vin. */
export function maturityKey(wine: Pick<UserWine, 'id' | 'peakMaturityYear'>): string {
  return `${wine.id ?? ''}:${wine.peakMaturityYear ?? ''}`;
}

export interface MaturedWine {
  wine: UserWine;
  /** Jour de l'alerte (même calcul que la notification). */
  at: Date;
}

/**
 * Vins à signaler sur le Dashboard : encore en cave, dont l'alerte de maturité est tombée il y a
 * moins de `days` jours et que l'utilisateur n'a pas encore ouverts depuis la carte ou la
 * notification. Les plus récents d'abord. (Ajouté le 13/12/2026, apogée 2027 → affiché à partir
 * du 13/12/2027.)
 */
export function maturedWines(
  wines: readonly UserWine[],
  now: Date,
  seen: ReadonlySet<string> = new Set(),
  days = MATURITY_CARD_DAYS,
): MaturedWine[] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const limit = today.getTime() - days * DAY_MS;
  const result: MaturedWine[] = [];
  for (const wine of wines) {
    const peak = wine.peakMaturityYear;
    if (!wine.id || !Number.isInteger(peak) || (wine.placements?.length ?? 0) === 0 || seen.has(maturityKey(wine))) continue;
    const at = maturityDate(wine.addedAt, peak as number);
    // On compare des jours : le vin apparaît dès le matin du jour de l'alerte.
    const day = new Date(at.getFullYear(), at.getMonth(), at.getDate()).getTime();
    if (day <= today.getTime() && day >= limit) result.push({ wine, at });
  }
  return result.sort((a, b) => b.at.getTime() - a.at.getTime());
}
