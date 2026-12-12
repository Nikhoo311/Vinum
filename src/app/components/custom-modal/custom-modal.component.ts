import { Component, EventEmitter, Input, Output, ViewChild } from '@angular/core';
import { IonModal, IonicModule } from '@ionic/angular';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * Feuille modale (bottom sheet) à points d'arrêt, avec pied de page fixe.
 * Le contenu est projeté tel quel ; le pied de page l'est via l'attribut `modal-footer`.
 *
 * `expandToScroll` est désactivé : sans cela, Ionic ne laisse défiler le contenu qu'au point
 * d'arrêt 1 ; avec un point d'arrêt maximal inférieur (0.95, 0.92…), tout glissement vers le
 * bas sur le formulaire faisait descendre la feuille au lieu de remonter le contenu. Désormais,
 * la feuille ne se déplace que si le contenu est déjà tout en haut.
 *
 * Dans ce mode, Ionic donne à la feuille la hauteur de son point d'arrêt (rien n'est caché sous
 * l'écran) : le pied de page se place donc directement en bas, sans marge à réserver.
 */
@Component({
  selector: 'app-custom-modal',
  standalone: true,
  templateUrl: './custom-modal.component.html',
  styleUrls: ['./custom-modal.component.scss'],
  imports: [IonicModule, TranslocoModule],
})
export class CustomModalComponent {
  @ViewChild(IonModal) private modal?: IonModal;

  @Input() isOpen = false;
  @Input() initialBreakpoint = 0.95;
  @Input() breakpoints: number[] = [0, 0.5, 0.7, 0.95];
  @Input() background: string | null = null;
  @Input() footerHasBackground = true;
  @Input() showCloseButton = true;
  /** Garde de fermeture : `true` (défaut) ferme toujours ; une fonction peut refuser. */
  @Input() canDismiss: boolean | (() => Promise<boolean>) = true;
  @Output() didDismiss = new EventEmitter<void>();

  dismiss(): void {
    void this.modal?.dismiss();
  }

  handleDidDismiss(): void {
    this.isOpen = false;
    this.didDismiss.emit();
  }
}
