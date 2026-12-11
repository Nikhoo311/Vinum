import { Injectable, Injector, inject, runInInjectionContext } from '@angular/core';
import { Firestore, addDoc, collection, collectionData } from '@angular/fire/firestore';
import { BehaviorSubject, Observable, catchError, distinctUntilChanged, map, of, switchMap } from 'rxjs';

import { DishFamily, isDishFamily } from '../types/DishFamily';
import { PAIRING_VERDICTS, PairingContext, PairingFeedback, PairingVerdict } from '../utils/pairing.util';
import { AuthService } from './auth.service';

const RECENT_DISHES_KEY_PREFIX = 'pairing-recent-dishes-';
/** La carte d'accord du Dashboard a déjà servi : plus de badge « Nouveau » ni de halo. */
const DISCOVERED_KEY_PREFIX = 'pairing-discovered-';
const MAX_RECENT_DISHES = 3;

/**
 * Accord mets-vin : avis enregistrés (`users/{uid}/pairings`, déduits de la note donnée en
 * ouvrant une bouteille pour un plat) et plats récents (sur l'appareil, comme la liste de souhaits).
 */
@Injectable({ providedIn: 'root' })
export class PairingService {
  private readonly firestore = inject(Firestore);
  private readonly authService = inject(AuthService);
  private readonly injector = inject(Injector);

  private readonly feedbackSubject = new BehaviorSubject<PairingFeedback[]>([]);
  readonly feedback$ = this.feedbackSubject.asObservable();

  constructor() {
    this.authService.currentUser$
      .pipe(
        map((user) => user?.id ?? null),
        distinctUntilChanged(),
        switchMap((uid) => (uid ? this.watchFeedback(uid) : of<PairingFeedback[]>([]))),
      )
      .subscribe((feedback) => this.feedbackSubject.next(feedback));
  }

  /** Contexte du calcul : type préféré de l'utilisateur, date du jour et avis déjà donnés. */
  context(now = new Date()): PairingContext {
    return {
      favoriteWineType: this.authService.currentUser?.favoriteWineType ?? null,
      now,
      feedback: this.feedbackSubject.value,
    };
  }

  async recordFeedback(wineId: string, family: DishFamily, verdict: PairingVerdict): Promise<void> {
    const uid = this.userId;
    if (!uid) return;
    const entry: PairingFeedback = { wineId, family, verdict, createdAt: new Date().toISOString() };
    const write = addDoc(collection(this.firestore, 'users', uid, 'pairings'), entry);
    // Hors ligne, l'écriture est mise en file : on n'attend pas le serveur (voir CaveService.settle).
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      write.catch((error) => console.error('Avis d’accord refusé par le serveur :', error));
    } else {
      await write;
    }
  }

  // ── Plats récents ─────────────────────────────────────────

  loadRecentDishes(): string[] {
    return this.readJson(RECENT_DISHES_KEY_PREFIX, (value) =>
      Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string').slice(0, MAX_RECENT_DISHES) : [],
    ) ?? [];
  }

  rememberDish(dishId: string): void {
    const recent = [dishId, ...this.loadRecentDishes().filter((id) => id !== dishId)].slice(0, MAX_RECENT_DISHES);
    this.writeJson(RECENT_DISHES_KEY_PREFIX, recent);
  }

  // ── Badge « Nouveau » ─────────────────────────────────────

  /** `true` après une première interaction avec la carte d'accord ou l'écran /home/pairing (sur cet appareil). */
  isDiscovered(): boolean {
    return this.readJson(DISCOVERED_KEY_PREFIX, (value) => value === true) ?? false;
  }

  markDiscovered(): void {
    this.writeJson(DISCOVERED_KEY_PREFIX, true);
  }

  // ── Internes ──────────────────────────────────────────────

  private get userId(): string {
    return this.authService.currentUser?.id ?? '';
  }

  private readJson<T>(prefix: string, parse: (value: unknown) => T | null): T | null {
    if (!this.userId) return null;
    try {
      const raw = localStorage.getItem(prefix + this.userId);
      return raw ? parse(JSON.parse(raw)) : null;
    } catch {
      return null;
    }
  }

  private writeJson(prefix: string, value: unknown): void {
    if (!this.userId) return;
    try {
      localStorage.setItem(prefix + this.userId, JSON.stringify(value));
    } catch {
      // Stockage plein ou indisponible : la fonctionnalité reste utilisable sans mémoire locale.
    }
  }

  private watchFeedback(uid: string): Observable<PairingFeedback[]> {
    return runInInjectionContext(this.injector, () =>
      collectionData(collection(this.firestore, 'users', uid, 'pairings')),
    ).pipe(
      map((documents) => documents.filter(isPairingFeedback)),
      catchError((error) => {
        console.error('Lecture des avis d’accord impossible :', error);
        return of<PairingFeedback[]>([]);
      }),
    );
  }
}

function isPairingFeedback(value: unknown): value is PairingFeedback {
  if (typeof value !== 'object' || value === null) return false;
  const data = value as Record<string, unknown>;
  return (
    typeof data['wineId'] === 'string' &&
    isDishFamily(data['family']) &&
    typeof data['verdict'] === 'string' &&
    (PAIRING_VERDICTS as readonly string[]).includes(data['verdict']) &&
    typeof data['createdAt'] === 'string'
  );
}
