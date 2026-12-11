import { Injectable, Injector, inject, runInInjectionContext } from '@angular/core';
import { Firestore, collection, collectionData, doc, setDoc, updateDoc, writeBatch } from '@angular/fire/firestore';
import { BehaviorSubject, Observable, catchError, distinctUntilChanged, map, of, switchMap, tap } from 'rxjs';

import { Tasting, TastingData } from '../models/tasting.model';
import { UserWine } from '../models/wine.model';
import { DishFamily } from '../types/DishFamily';
import { verdictFromRating } from '../utils/pairing.util';
import { normalizeTasting, snoozeUntil, staleTastings } from '../utils/tasting.util';
import { omitUndefined } from '../utils/wine.util';
import { AuthService } from './auth.service';
import { CaveService } from './cave.service';
import { PairingService } from './pairing.service';

const RATINGS_RESET_KEY_PREFIX = 'tasting-ratings-reset-';

/**
 * Historique des dégustations (`users/{uid}/tastings`) : chaque bouteille ouverte depuis l'accord
 * mets-vin, avec sa note. Les notes restent après le départ du vin de la cave et comptent dans
 * la note moyenne du Dashboard ; une dégustation non notée déclenche un rappel le lendemain.
 */
@Injectable({ providedIn: 'root' })
export class TastingService {
  private readonly firestore = inject(Firestore);
  private readonly authService = inject(AuthService);
  private readonly caveService = inject(CaveService);
  private readonly pairingService = inject(PairingService);
  private readonly injector = inject(Injector);

  private readonly tastingsSubject = new BehaviorSubject<Tasting[]>([]);
  readonly tastings$ = this.tastingsSubject.asObservable();
  /** L'historique de l'utilisateur connecté a été lu au moins une fois (même vide). */
  private tastingsLoaded = false;
  /** Utilisateur dont l'historique a déjà été nettoyé pendant cette session. */
  private purgedUid: string | null = null;

  constructor() {
    this.authService.currentUser$
      .pipe(
        map((user) => user?.id ?? null),
        distinctUntilChanged(),
        tap(() => (this.tastingsLoaded = false)),
        switchMap((uid) => (uid ? this.watchTastings(uid).pipe(map((tastings) => ({ uid, tastings }))) : of({ uid, tastings: [] as Tasting[] }))),
      )
      .subscribe(({ uid, tastings }) => {
        this.tastingsLoaded = uid !== null;
        this.tastingsSubject.next(tastings);
        // Une fois par session : les dégustations jamais notées et périmées sont supprimées.
        if (uid && this.purgedUid !== uid && tastings.length) {
          this.purgedUid = uid;
          const stale = staleTastings(tastings, new Date());
          if (stale.length) {
            this.deleteTastings(uid, stale).catch((error) => console.error('Nettoyage des dégustations impossible :', error));
          }
        }
      });
  }

  /**
   * « Réinitialiser le compteur » de la note moyenne : supprime les dégustations notées.
   * Les bouteilles encore à noter restent, et les vins en cave gardent leur note.
   */
  async resetRatings(): Promise<void> {
    const uid = this.authService.currentUser?.id;
    if (!uid) return;
    const rated = this.tastingsSubject.value.filter((tasting) => typeof tasting.rating === 'number');
    await this.deleteTastings(uid, rated);
    try {
      localStorage.setItem(RATINGS_RESET_KEY_PREFIX + uid, new Date().toISOString());
    } catch {
      // Stockage indisponible : la note moyenne reprendra celle de la cave tant qu'aucune bouteille n'est notée.
    }
  }

  /**
   * La note moyenne a déjà été remise à zéro sur cet appareil. Tant que ce n'est pas le cas et qu'aucune
   * dégustation n'est notée, le Dashboard affiche la moyenne des vins notés de la cave (comptes antérieurs
   * à l'historique des dégustations).
   */
  hasResetRatings(): boolean {
    const uid = this.authService.currentUser?.id;
    if (!uid) return false;
    try {
      return localStorage.getItem(RATINGS_RESET_KEY_PREFIX + uid) !== null;
    } catch {
      return false;
    }
  }

  /** Supprime des dégustations par lots (Firestore limite un lot à 500 écritures). */
  private async deleteTastings(uid: string, tastings: readonly Tasting[]): Promise<void> {
    for (let start = 0; start < tastings.length; start += 450) {
      const batch = writeBatch(this.firestore);
      for (const tasting of tastings.slice(start, start + 450)) {
        batch.delete(doc(this.firestore, 'users', uid, 'tastings', tasting.id));
      }
      await this.settle(batch.commit());
    }
  }

  /** Vrai dès la première lecture de l'historique de l'utilisateur connecté. */
  get isLoaded(): boolean {
    return this.tastingsLoaded;
  }

  get tastings(): Tasting[] {
    return this.tastingsSubject.value;
  }

  findTasting(id: string | null | undefined): Tasting | undefined {
    return id ? this.tastingsSubject.value.find((tasting) => tasting.id === id) : undefined;
  }

  /** Enregistre une bouteille ouverte (avec sa note si elle a été donnée tout de suite). */
  async recordOpening(
    wine: UserWine,
    details: { rating?: number | null; family?: DishFamily | null; dishId?: string | null } = {},
  ): Promise<Tasting | null> {
    const uid = this.authService.currentUser?.id;
    if (!uid || !wine.id) return null;

    const now = new Date().toISOString();
    const rated = typeof details.rating === 'number';
    const data: TastingData = omitUndefined({
      wineId: wine.id,
      name: wine.name,
      type: wine.type,
      vintage: wine.vintage,
      region: wine.region,
      openedAt: now,
      rating: rated ? (details.rating as number) : undefined,
      ratedAt: rated ? now : undefined,
      family: details.family ?? undefined,
      dishId: details.dishId ?? undefined,
    });
    const tastingRef = doc(collection(this.firestore, 'users', uid, 'tastings'));
    await this.settle(setDoc(tastingRef, data));
    return { id: tastingRef.id, ...data };
  }

  /**
   * Note une dégustation après coup (rappel, Dashboard). Met aussi à jour la fiche du vin s'il est
   * encore en cave, et l'avis sur l'accord quand la bouteille a été ouverte pour un plat.
   */
  async rate(tasting: Tasting, rating: number): Promise<void> {
    const uid = this.authService.currentUser?.id;
    if (!uid) return;

    await this.settle(
      updateDoc(doc(this.firestore, 'users', uid, 'tastings', tasting.id), { rating, ratedAt: new Date().toISOString() }),
    );
    if (this.caveService.cave.some((wine) => wine.id === tasting.wineId)) {
      await this.caveService.updateWineRating(tasting.wineId, rating);
    }
    if (tasting.family) {
      this.pairingService
        .recordFeedback(tasting.wineId, tasting.family, verdictFromRating(rating))
        .catch((error) => console.error('Enregistrement de l’avis d’accord impossible :', error));
    }
  }

  /**
   * « Plus tard » : la carte « À noter » disparaît jusqu'au rappel (ce soir ou demain à 20 h,
   * voir `snoozeUntil`). Renvoie l'heure du rappel.
   */
  async snooze(tasting: Tasting, now = new Date()): Promise<Date> {
    const uid = this.authService.currentUser?.id;
    const until = snoozeUntil(now);
    if (!uid) return until;
    await this.settle(updateDoc(doc(this.firestore, 'users', uid, 'tastings', tasting.id), { remindAt: until.toISOString() }));
    return until;
  }

  /** Hors ligne, l'écriture est mise en file : on n'attend pas le serveur (voir CaveService.settle). */
  private async settle(write: Promise<unknown>): Promise<void> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      write.catch((error) => console.error('Écriture différée refusée par le serveur :', error));
      return;
    }
    await write;
  }

  private watchTastings(uid: string): Observable<Tasting[]> {
    return runInInjectionContext(this.injector, () =>
      collectionData(collection(this.firestore, 'users', uid, 'tastings'), { idField: 'id' }),
    ).pipe(
      map((documents) =>
        documents
          .map((document) => normalizeTasting(document))
          .filter((tasting): tasting is Tasting => tasting !== null)
          .sort((a, b) => b.openedAt.localeCompare(a.openedAt)),
      ),
      catchError((error) => {
        console.error('Lecture des dégustations impossible :', error);
        return of<Tasting[]>([]);
      }),
    );
  }
}
