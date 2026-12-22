import React from 'react';
import { Scanner, setZXingModuleOverrides } from '@yudiel/react-qr-scanner';
import zxingWasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';

// The decoder is WebAssembly. By default the library downloads it from a public CDN at run time. That would put a
// third-party host between the desk and the handover, and the app's Content-Security-Policy does not allow it. Serve
// the file from this app instead.
setZXingModuleOverrides({
  locateFile: (path, prefix) => (path.endsWith('.wasm') ? zxingWasmUrl : prefix + path),
});

/** Phone or laptop camera QR reader. Loaded on demand (see ScanHandover) so it stays out of the main bundle. */
export default function QrCameraScanner({ onCode, onError }) {
  return (
    <div className="max-w-sm overflow-hidden rounded-xl border border-slate-300" data-testid="camera-scanner">
      <Scanner
        formats={['qr_code']}
        constraints={{ facingMode: 'environment' }}
        onScan={(codes) => {
          const value = codes?.[0]?.rawValue;
          if (value) onCode(value);
        }}
        onError={(error) => onError?.(error)}
        sound={false}
      />
    </div>
  );
}
