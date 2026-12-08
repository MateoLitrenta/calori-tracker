# Cámara para códigos de barras

**Escanear con cámara** solicita acceso sólo al pulsar el botón. Calori prefiere la cámara trasera y registra EAN-13, EAN-8 y UPC-A. ZXing se carga al abrir el visor y decodifica los cuadros en el dispositivo. La búsqueda de producto recibe únicamente el código detectado.

Cerrar el visor, salir del flujo, poner la app en segundo plano u ocultar la pestaña detiene la cámara. Si el permiso llega después de cancelar, el flujo libera el stream antes de mostrarlo. Si el usuario deniega el permiso o el dispositivo carece de cámara, puede seguir usando el campo manual.

## Web, Android e iOS

La web requiere HTTPS o un origen local seguro para ofrecer cámara. En Calori Lab, Capacitor 8 solicita el permiso nativo para el mismo WebView empaquetado. Android declara `android.permission.CAMERA` y deja la cámara como característica opcional. iOS declara `NSCameraUsageDescription`. [API de medios del navegador](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia) · [Configuración de Capacitor 8](https://capacitorjs.com/docs/v8/config)

Usá la [guía de Calori Lab](mobile-foundation-8a.md#preparar-el-laboratorio-en-la-mac) y reconstruí la app para incluir los permisos en el binario. Los comandos producen sólo compilaciones Debug para el laboratorio.

```bash
npm run mobile:android
adb -s <serie-del-emulador> install -r android/app/build/outputs/apk/debug/app-debug.apk

npm run mobile:ios
xcrun simctl install <udid-del-simulador> ios/build/simulator/Build/Products/Debug-iphonesimulator/App.app
```

## Verificación focalizada

```bash
node --test tests/barcode-camera.test.mjs
```

La prueba decodifica los tres formatos desde cuadros sintéticos y descarta un checksum inválido. También comprueba que se libere el stream al cancelar durante el permiso o el inicio del video.

En un fixture Debug con el componente y los archivos nativos de Calori Lab, Android 16 API 36 ARM64 solicitó el permiso al abrir la cámara. Denegarlo dejó disponible el ingreso manual. Al concederlo, el WebView leyó un EAN-8 desde una imagen sintética en la cámara trasera virtual. La lectura, el cierre manual y el paso a segundo plano liberaron el stream. Al volver a la app la cámara siguió cerrada.

El fixture Debug para iPhone 17 Pro en iOS 26.5 compiló e incluyó `NSCameraUsageDescription`. XCUITest abrió el visor con el patrón de video sintético del simulador. Al cerrarlo reapareció el botón para escanear y el campo manual quedó disponible. La lectura de envases requiere una cámara física. También queda pendiente comprobar luz y foco reales en ambas plataformas. [Limitación de captura de iOS Simulator](https://developer.apple.com/documentation/avfoundation/avcam-building-a-camera-app)
