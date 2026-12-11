import { TranslocoService } from '@jsverse/transloco';

import { AVAILABLE_LANGS } from '../../transloco-root.module';

/**
 * Traduit une clé dans toutes les langues de l'application, pour reconnaître un texte enregistré
 * dans une autre langue que la langue courante (ex. accords par défaut d'anciennes fiches).
 * Les langues pas encore chargées renvoient la langue de repli : voir `preloadAllLangs`.
 */
export function translateInAllLangs(transloco: TranslocoService): (key: string) => string[] {
  return (key) => AVAILABLE_LANGS.map((lang) => transloco.translate(key, {}, lang));
}

/** Charge en arrière-plan les traductions de toutes les langues (petits fichiers embarqués). */
export function preloadAllLangs(transloco: TranslocoService): void {
  for (const lang of AVAILABLE_LANGS) {
    transloco.load(lang).subscribe({ error: (error) => console.error(`Chargement de la langue ${lang} impossible :`, error) });
  }
}
