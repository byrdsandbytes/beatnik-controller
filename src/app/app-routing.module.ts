import { NgModule } from '@angular/core';
import { PreloadAllModules, RouterModule, Routes } from '@angular/router';

const routes: Routes = [
  {
    path: '',
    loadChildren: () => import('./tabs/tabs.module').then(m => m.TabsPageModule)
  },
  {
    path: 'server-status',
    loadChildren: () => import('./pages/server-status/server-status.module').then(m => m.ServerStatusPageModule)
  },
  {
    path: 'devices',
    children: [
      {
        path: '',
        loadChildren: () => import('./pages/devices/devices.module').then(m => m.DevicesPageModule)
      },
      {
        path: ':id',
        loadChildren: () => import('./pages/devices/device-details/device-details.module').then(m => m.DeviceDetailsPageModule)
      }
    ]
  },
  {
    path: 'clients',
    children: [
      {
        path: ':id',
        loadChildren: () => import('./pages/clients/client-details/client-details.module').then(m => m.ClientDetailsPageModule)
      }
    ]
  },
  {
    path: 'streams',
    children: [
      {
        path: '',
        loadChildren: () => import('./pages/streams/streams.module').then(m => m.StreamsPageModule)
      },
      {
        path: ':id',
        loadChildren: () => import('./pages/streams/stream-details/stream-details.module').then(m => m.StreamDetailsPageModule)
      }
    ]
  },
  {
    path: 'menu',
    children: [
      {
        path: '',
        loadChildren: () => import('./pages/menu/menu.module').then(m => m.MenuPageModule)
      },



      // {
      //   path: 'about',
      //   loadChildren: () => import('./pages/about/about.module').then(m => m.AboutPageModule)
      // }

    ]
  },
  {
    path: 'settings',
    loadChildren: () => import('./pages/settings/settings.module').then(m => m.SettingsPageModule)
  },
  {
    path: 'households',
    children: [
      {
        path: '',
        loadChildren: () => import('./pages/households/households.module').then(m => m.HouseholdsPageModule)
      },
      {
        path: ':id',
        loadChildren: () => import('./pages/households/household-detail/household-detail.module').then(m => m.HouseholdDetailPageModule)
      }
    ]
  },
  {
    // Hidden developer route (not linked): /esp32-eq/<ip>[?tab=eq]. Users open ESP32s from the client details.
    path: 'esp32-eq',
    loadChildren: () => import('./pages/esp32-eq/esp32-eq.module').then(m => m.Esp32EqPageModule)
  },
  {
    path: 'zeroconf',
    loadChildren: () => import('./pages/zeroconf/zeroconf.module').then( m => m.ZeroconfPageModule)
  },
  {
    path: 'setup-server/:ip',
    loadChildren: () => import('./pages/setup/setup-server/setup-server.module').then( m => m.SetupServerPageModule)
  },
  {
    path: 'camilla-dsp',
    loadChildren: () => import('./pages/camilla-dsp/camilla-dsp.module').then( m => m.CamillaDspPageModule)
  },
  {
    path: 'ble-wifi-setup',
    loadChildren: () => import('./pages/setup/ble-wifi-setup/ble-wifi-setup.module').then( m => m.BleWifiSetupPageModule)
  },
  {
    path: 'setup-soundcard/:id',
    loadChildren: () => import('./pages/setup/setup-soundcard/setup-soundcard.module').then( m => m.SetupSoundcardPageModule)
  },
  {
    path: 'setup-device-group-name/:ip',
    loadChildren: () => import('./pages/setup/setup-device-group-name/setup-device-group-name.module').then( m => m.SetupDeviceGroupNamePageModule)
  },
  {
    path: 'volume-presets',
    loadChildren: () => import('./pages/volume-presets/volume-presets.module').then( m => m.VolumePresetsPageModule)
  },
  {
    path: 'volume-preset-edit',
    loadChildren: () => import('./pages/volume-preset-edit/volume-preset-edit.module').then( m => m.VolumePresetEditPageModule)
  },
  {
    path: 'stream-presets',
    loadChildren: () => import('./pages/streams/stream-presets/stream-presets.module').then( m => m.StreamPresetsPageModule)
  },
  {
    path: 'stream-preset-edit',
    loadChildren: () => import('./pages/streams/stream-preset-edit/stream-preset-edit.module').then( m => m.StreamPresetEditPageModule)
  },
  {
    path: 'beatnik-update',
    loadChildren: () => import('./pages/beatnik-update/beatnik-update.module').then( m => m.BeatnikUpdatePageModule)
  },
  {
    // Fullscreen now playing of one room (e.g. an iPad on the wall): /now-playing/<group id>
    path: 'now-playing',
    loadChildren: () => import('./pages/now-playing/now-playing.module').then(m => m.NowPlayingPageModule)
  },
  {
    // Fullscreen music visualizer driven by CamillaDSP levels: /visualizer?url=ws://<device>:1234
    path: 'visualizer',
    loadChildren: () => import('./pages/visualizer/visualizer.module').then(m => m.VisualizerPageModule)
  },
  {
    path: 'full-scrren-dsp',
    loadChildren: () => import('./pages/full-scrren-dsp/full-scrren-dsp.module').then( m => m.FullScrrenDspPageModule)
  },


];
@NgModule({
  imports: [
    RouterModule.forRoot(routes, { preloadingStrategy: PreloadAllModules })
  ],
  exports: [RouterModule]
})
export class AppRoutingModule { }
