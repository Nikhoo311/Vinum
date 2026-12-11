import { Tasting } from '../models/tasting.model';
import {
  averageTastingRating,
  daysSinceOpening,
  normalizeTasting,
  planTastingReminders,
  reminderDate,
  reminderIdFor,
  snoozeUntil,
  staleTastings,
  tastingsToRate,
} from './tasting.util';
import { notificationIdFor } from './maturity.util';

const makeTasting = (overrides: Partial<Tasting> = {}): Tasting => ({
  id: 't-1',
  wineId: 'wine-1',
  name: 'Château Test',
  type: 'red',
  vintage: 2018,
  region: 'Bordeaux',
  openedAt: '2026-12-10T19:00:00',
  ...overrides,
});

describe('tasting.util', () => {
  describe('averageTastingRating', () => {
    it('fait la moyenne des notes des bouteilles retirées', () => {
      const tastings = [makeTasting({ id: '1', rating: 4 }), makeTasting({ id: '2', wineId: 'b', rating: 2 })];
      expect(averageTastingRating(tastings)).toEqual({ average: 3, count: 2 });
    });

    it('compte chaque bouteille, même pour un vin dégusté plusieurs fois', () => {
      const tastings = [makeTasting({ id: '1', rating: 5 }), makeTasting({ id: '2', rating: 4 }), makeTasting({ id: '3', rating: 3 })];
      expect(averageTastingRating(tastings)).toEqual({ average: 4, count: 3 });
    });

    it('ignore les bouteilles non notées et renvoie 0 sans note', () => {
      expect(averageTastingRating([makeTasting()])).toEqual({ average: 0, count: 0 });
      expect(averageTastingRating([])).toEqual({ average: 0, count: 0 });
    });

    it('arrondit au dixième', () => {
      const tastings = [makeTasting({ id: '1', rating: 4 }), makeTasting({ id: '2', rating: 4.5 }), makeTasting({ id: '3', rating: 3 })];
      expect(averageTastingRating(tastings).average).toBe(3.8);
    });
  });

  it('liste les dégustations à noter de la dernière semaine, les plus récentes d’abord', () => {
    const now = new Date('2026-12-11T12:00:00');
    const tastings = [
      makeTasting({ id: 'old', openedAt: '2026-11-20T19:00:00' }),
      makeTasting({ id: 'rated', openedAt: '2026-12-10T19:00:00', rating: 4 }),
      makeTasting({ id: 'a', openedAt: '2026-12-09T19:00:00' }),
      makeTasting({ id: 'b', openedAt: '2026-12-10T19:00:00' }),
    ];
    expect(tastingsToRate(tastings, now).map((t) => t.id)).toEqual(['b', 'a']);
  });

  it('programme le rappel le lendemain de l’ouverture à 20 h', () => {
    const at = reminderDate('2026-12-31T22:30:00');
    expect([at.getFullYear(), at.getMonth(), at.getDate(), at.getHours(), at.getMinutes()]).toEqual([2027, 0, 1, 20, 0]);
  });

  it('ne programme que les rappels non notés et à venir', () => {
    const now = new Date('2026-12-11T12:00:00');
    const plan = planTastingReminders(
      [
        makeTasting({ id: 'future', openedAt: '2026-12-10T19:00:00' }),
        makeTasting({ id: 'past', openedAt: '2026-12-08T19:00:00' }),
        makeTasting({ id: 'rated', openedAt: '2026-12-10T19:00:00', rating: 3 }),
      ],
      now,
    );
    expect(plan.map((p) => p.tasting.id)).toEqual(['future']);
  });

  describe('« Plus tard »', () => {
    const parts = (date: Date) => [date.getDate(), date.getHours(), date.getMinutes()];

    it('reporte à ce soir 20 h, ou à demain 20 h s’il reste moins d’une heure', () => {
      expect(parts(snoozeUntil(new Date('2026-12-11T05:21:00')))).toEqual([11, 20, 0]);
      expect(parts(snoozeUntil(new Date('2026-12-11T19:00:00')))).toEqual([11, 20, 0]);
      expect(parts(snoozeUntil(new Date('2026-12-11T19:30:00')))).toEqual([12, 20, 0]);
      expect(parts(snoozeUntil(new Date('2026-12-11T22:00:00')))).toEqual([12, 20, 0]);
    });

    it('masque la carte « À noter » jusqu’à l’heure du rappel', () => {
      const tasting = makeTasting({ id: 'later', remindAt: '2026-12-11T20:00:00' });
      expect(tastingsToRate([tasting], new Date('2026-12-11T12:00:00'))).toEqual([]);
      expect(tastingsToRate([tasting], new Date('2026-12-11T20:30:00')).map((t) => t.id)).toEqual(['later']);
    });

    it('programme le rappel à l’heure choisie, même si celui du lendemain est passé', () => {
      const now = new Date('2026-12-12T09:00:00');
      const plan = planTastingReminders([makeTasting({ openedAt: '2026-12-10T19:00:00', remindAt: '2026-12-12T20:00:00' })], now);
      expect(plan.map((p) => parts(p.at))).toEqual([[12, 20, 0]]);
    });

    it('lit remindAt seulement s’il est une date valide', () => {
      const base = { id: 't', wineId: 'w', name: 'A', type: 'red', openedAt: '2026-12-10T19:00:00' };
      expect(normalizeTasting({ ...base, remindAt: '2026-12-11T20:00:00' })?.remindAt).toBe('2026-12-11T20:00:00');
      expect(normalizeTasting({ ...base, remindAt: 'bientôt' })?.remindAt).toBeUndefined();
    });
  });

  it('supprime seulement les dégustations jamais notées, périmées et sans rappel à venir', () => {
    const now = new Date('2026-12-20T12:00:00');
    const tastings = [
      makeTasting({ id: 'stale', openedAt: '2026-12-01T19:00:00' }),
      makeTasting({ id: 'rated', openedAt: '2026-12-01T19:00:00', rating: 4 }),
      makeTasting({ id: 'recent', openedAt: '2026-12-18T19:00:00' }),
      makeTasting({ id: 'snoozed', openedAt: '2026-12-01T19:00:00', remindAt: '2026-12-20T20:00:00' }),
    ];
    expect(staleTastings(tastings, now).map((t) => t.id)).toEqual(['stale']);
  });

  it('donne au rappel un identifiant distinct de l’alerte de maturité du vin', () => {
    expect(reminderIdFor('abc')).not.toBe(notificationIdFor('abc'));
    expect(reminderIdFor('abc')).toBe(reminderIdFor('abc'));
  });

  it('compte les jours depuis l’ouverture', () => {
    const now = new Date('2026-12-11T08:00:00');
    expect(daysSinceOpening('2026-12-11T07:00:00', now)).toBe(0);
    expect(daysSinceOpening('2026-12-10T23:00:00', now)).toBe(1);
    expect(daysSinceOpening('2026-12-08T12:00:00', now)).toBe(3);
  });

  describe('normalizeTasting', () => {
    it('lit un document complet', () => {
      const raw = { ...makeTasting({ rating: 4.5, ratedAt: '2026-12-11', family: 'fish', dishId: 'sole' }) };
      expect(normalizeTasting(raw)).toEqual(raw);
    });

    it('rejette un document inexploitable', () => {
      expect(normalizeTasting({ id: 'x', wineId: 'w', name: 'N', type: 'beer', openedAt: '2026-01-01' })).toBeNull();
      expect(normalizeTasting(null)).toBeNull();
    });

    it('ignore une note hors bornes et une famille inconnue', () => {
      const result = normalizeTasting({ ...makeTasting(), rating: 9, family: 'pizza' });
      expect(result?.rating).toBeUndefined();
      expect(result?.family).toBeUndefined();
    });
  });
});
