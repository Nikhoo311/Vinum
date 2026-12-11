import { Component, DestroyRef, EventEmitter, Input, OnInit, Output, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { IonicModule } from '@ionic/angular';
import { TranslocoModule } from '@jsverse/transloco';

import { DISH_FAMILIES, DISH_FAMILY_ICONS, DishFamily } from '../../core/types/DishFamily';
import { FRENCH_WINE_REGIONS, WINE_TYPES, WINE_TYPE_CONFIG, WineType, isWineType } from '../../core/types/WineType';
import { defaultPairingFamilies, parsePairingFamilies } from '../../core/utils/pairing.util';
import { InputComponent } from '../input/input.component';
import { StepperComponent } from '../stepper/stepper.component';
import { TextAreaInputComponent } from '../text-area-input/text-area-input.component';
import { WinesRadioGroupComponent } from '../wines-radio-group/wines-radio-group.component';
import { SelectComponent, SelectOption } from '../select/select.component';

/**
 * Formulaire d'un vin, partagé par l'ajout et la modification.
 * Le groupe de contrôles est fourni par le parent (voir `createWineForm`).
 */
@Component({
  selector: 'app-add-wine-form',
  standalone: true,
  imports: [IonicModule, ReactiveFormsModule, TranslocoModule, InputComponent, WinesRadioGroupComponent, StepperComponent, TextAreaInputComponent, SelectComponent],
  templateUrl: './add-wine-form.component.html',
  styleUrls: ['./add-wine-form.component.scss'],
})
export class AddWineFormComponent implements OnInit {
  private readonly destroyRef = inject(DestroyRef);

  @Input({ required: true }) form!: FormGroup;
  @Input() formId = 'add-wine-form';
  @Input() maxQuantity = 1;
  @Input() showQuantity = true;
  /** Premier emplacement, utilisé lorsque le formulaire ajoute plusieurs bouteilles depuis le catalogue. */
  @Input() firstSlotControl: FormControl<string> | null = null;
  @Input() firstSlotOptions: SelectOption[] = [];
  @Output() formSubmit = new EventEmitter<void>();

  readonly WINE_TYPE_CONFIG = WINE_TYPE_CONFIG;
  readonly FRENCH_WINE_REGIONS = FRENCH_WINE_REGIONS;
  /** Les 9 familles de plats, avec les mêmes icônes et libellés courts que l'écran d'accords. */
  readonly familyOptions = DISH_FAMILIES.map((id) => ({
    id,
    icon: DISH_FAMILY_ICONS[id],
    labelKey: `PAIRING.SHORT.${id.toUpperCase()}`,
  }));

  ngOnInit(): void {
    // Choisir un type pré-coche les familles qui lui conviennent (voir applyDefaultFamilies).
    this.form.controls['type'].valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((type) => this.applyDefaultFamilies(type));
  }

  private get selectedFamilies(): DishFamily[] {
    return parsePairingFamilies(this.form.controls['pairingFamilies']?.value);
  }

  isFamilySelected(family: DishFamily): boolean {
    return this.selectedFamilies.includes(family);
  }

  toggleFamily(family: DishFamily): void {
    const control = this.form.controls['pairingFamilies'];
    const current = this.selectedFamilies;
    const next = current.includes(family) ? current.filter((item) => item !== family) : [...current, family];
    control.setValue(parsePairingFamilies(next));
    control.markAsDirty();
  }

  get type(): WineType {
    return (this.form.controls['type'].value as WineType) || WineType.RED;
  }

  /** Nom saisi (vide tant que rien n'est saisi : le gabarit affiche alors un libellé par défaut). */
  get previewName(): string {
    return this.form.controls['name'].value?.trim() ?? '';
  }

  get previewVintage(): number | string {
    return this.form.controls['vintage'].value || '—';
  }

  get previewDomain(): string {
    return this.form.controls['domain'].value?.trim() ?? '';
  }

  get quantity(): number {
    return Number(this.form.controls['quantity'].value) || 1;
  }

  get remainingSlots(): number {
    return Math.max(0, this.maxQuantity - this.quantity);
  }

  get showsFirstSlot(): boolean {
    return this.firstSlotControl !== null && this.firstSlotOptions.length > 0;
  }

  get regionOptions(): SelectOption[] {
    return FRENCH_WINE_REGIONS.map((region) => ({ value: region, label: region }));
  }

  /**
   * Pré-coche les familles du nouveau type, sauf si l'utilisateur a composé sa propre sélection :
   * on ne remplace qu'une sélection vide ou égale aux familles proposées pour un type.
   */
  private applyDefaultFamilies(type: unknown): void {
    const control = this.form.controls['pairingFamilies'];
    if (!control || !isWineType(type)) return;

    const current = this.selectedFamilies.join(',');
    const isUntouched = current === '' || WINE_TYPES.some((known) => defaultPairingFamilies(known).join(',') === current);
    if (isUntouched) control.setValue(defaultPairingFamilies(type));
  }
}
