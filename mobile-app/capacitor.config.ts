import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'br.com.oblivionco.mobile',
  appName: 'Oblivion-CO 7032',
  webDir: 'www',
  server: {
    cleartext: false,
    androidScheme: 'https',
    allowNavigation: [
      'oblivionco.com.br',
      '*.oblivionco.com.br',
      'github.com',
      '*.githubusercontent.com'
    ]
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#07090f',
    captureInput: true,
    webContentsDebuggingEnabled: false
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1800,
      launchAutoHide: true,
      backgroundColor: '#07090f',
      androidSplashResourceName: 'splash',
      androidScaleType: 'CENTER_CROP',
      showSpinner: true,
      spinnerColor: '#f5b942'
    },
    StatusBar: {
      overlaysWebView: true,
      style: 'DARK',
      backgroundColor: '#07090f'
    }
  }
};

export default config;
