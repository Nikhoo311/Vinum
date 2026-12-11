import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { environment } from '../../environments/environment';
import { HomePage } from './home.page';

const routes: Routes = [
  {
    path: '',
    component: HomePage,
  },
  ...(environment.features.pairing
    ? [
        {
          path: 'pairing',
          loadComponent: () => import('../pairing/pairing.page').then((m) => m.PairingPage),
        },
        {
          path: 'pairing/results',
          loadComponent: () => import('../pairing/pairing-results.page').then((m) => m.PairingResultsPage),
        },
      ]
    : []),
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule]
})
export class HomePageRoutingModule {}
