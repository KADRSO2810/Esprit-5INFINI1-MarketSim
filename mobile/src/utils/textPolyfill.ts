/**
 * Polyfill léger TextEncoder/TextDecoder pour garantir la compatibilité
 * de @stomp/stompjs sur tous les runtimes Android Hermes / JSC.
 */
export function ensureTextEncodingPolyfill(): void {
  const g = globalThis as Record<string, unknown>;

  if (typeof g.TextEncoder === 'undefined') {
    g.TextEncoder = class SimpleTextEncoder {
      encode(str: string): Uint8Array {
        const utf8 = unescape(encodeURIComponent(str));
        const arr = new Uint8Array(utf8.length);
        for (let i = 0; i < utf8.length; i += 1) {
          arr[i] = utf8.charCodeAt(i);
        }
        return arr;
      }
    };
  }

  if (typeof g.TextDecoder === 'undefined') {
    g.TextDecoder = class SimpleTextDecoder {
      decode(input?: ArrayBuffer | ArrayBufferView): string {
        if (!input) return '';
        const bytes =
          input instanceof Uint8Array
            ? input
            : ArrayBuffer.isView(input)
              ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
              : new Uint8Array(input);
        let binary = '';
        for (let i = 0; i < bytes.length; i += 1) {
          binary += String.fromCharCode(bytes[i]);
        }
        try {
          return decodeURIComponent(escape(binary));
        } catch {
          return binary;
        }
      }
    };
  }
}
