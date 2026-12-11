import { DishFamily } from '../types/DishFamily';
import { WineType } from '../types/WineType';

/**
 * Bouteille ouverte (`users/{uid}/tastings/{id}`). Garde le nom et la note du vin même quand
 * la fiche a quitté la cave : la note moyenne du Dashboard en tient compte.
 */
export interface Tasting {
  id: string;
  wineId: string;
  name: string;
  type: WineType;
  vintage: number;
  region: string;
  /** Date d'ouverture (ISO 8601). */
  openedAt: string;
  /** Note de 0 à 5 (demi-points) ; absente tant que la dégustation n'est pas notée. */
  rating?: number;
  ratedAt?: string;
  /**
   * Notation reportée (« Plus tard ») jusqu'à cette date (ISO 8601) : la carte « À noter » est
   * masquée d'ici là et le rappel part à cette heure-là.
   */
  remindAt?: string;
  /** Plat de l'accord mets-vin, quand la bouteille a été ouverte pour un plat. */
  family?: DishFamily;
  dishId?: string;
}

/** Contenu enregistré (sans identifiant). */
export type TastingData = Omit<Tasting, 'id'>;
