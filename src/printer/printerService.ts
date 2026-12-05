import type { ItemView } from '../domain/types';
import { PrinterUserError } from './printerMessages';
import type { MediaSize } from './printJob';
import { createBluetoothPrinter } from './bluetoothPrinter';
import { createUsbPrinter } from './usbPrinter';

export type { MediaSize } from './printJob';

export type PrinterState =
  | { status: 'unsupported' }
  /** `connectOnPrint`: printing connects by itself (Bluetooth asks for the printer on the first print). */
  | {
      status: 'disconnected';
      connectOnPrint: boolean;
      /** Bluetooth: a printer was picked earlier, so the next print reconnects without asking. */
      printerKnown?: boolean;
    }
  | { status: 'connecting' }
  | { status: 'ready'; model: string; media: MediaSize | null }
  | { status: 'printing'; model: string; media: MediaSize | null }
  | { status: 'error'; message: string };

export interface Printer {
  getState(): PrinterState;
  subscribe(listener: (s: PrinterState) => void): () => void;
  /** Reconnects to a printer the user granted access to earlier and follows plug events. */
  init(): Promise<void>;
  /** Asks the user to pick the printer. */
  connect(): Promise<void>;
  /** Withdraws the permission for the printer. */
  disconnect(): Promise<void>;
  /**
   * Makes sure a printer is connected, asking the user to pick one where needed; false when no
   * printer is available or the user cancelled. Must be called from a user gesture (a tap).
   */
  ensureConnected(): Promise<boolean>;
  /** Prints one label; rejects with a PrinterUserError carrying a German message. */
  print(item: ItemView): Promise<void>;
}

export const UNSUPPORTED_MESSAGE =
  'Direktdruck geht in Chrome oder Edge am PC (USB) und in Chrome auf Android-Handys (Bluetooth).';

/** Whether a print button can do something now. */
export function canPrint(state: PrinterState): boolean {
  return state.status === 'ready' || (state.status === 'disconnected' && state.connectOnPrint);
}

function unsupportedPrinter(): Printer {
  const state: PrinterState = { status: 'unsupported' };
  return {
    getState: () => state,
    subscribe: () => () => {},
    init: async () => {},
    connect: async () => {
      throw new PrinterUserError(UNSUPPORTED_MESSAGE);
    },
    disconnect: async () => {},
    ensureConnected: async () => false,
    print: async () => {
      throw new PrinterUserError(UNSUPPORTED_MESSAGE);
    },
  };
}

/** Android phones (Chrome 157+ also exposes WebHID there, but the label printer is reached by Bluetooth). */
export function isAndroid(nav: { userAgent: string; userAgentData?: { platform?: string } }): boolean {
  return nav.userAgentData?.platform === 'Android' || /Android/i.test(nav.userAgent);
}

/**
 * Bluetooth on Android phones; elsewhere USB where the browser has WebHID (PC), otherwise
 * Bluetooth where it has Web Bluetooth.
 */
export function createPrinterService(
  apis: { hid?: HID; bluetooth?: Bluetooth; android?: boolean } = typeof navigator !== 'undefined'
    ? {
        hid: navigator.hid,
        bluetooth: navigator.bluetooth,
        android: isAndroid(navigator as Navigator & { userAgentData?: { platform?: string } }),
      }
    : {},
): Printer {
  if (apis.android && apis.bluetooth) return createBluetoothPrinter();
  if (apis.hid) return createUsbPrinter(apis.hid);
  if (apis.bluetooth) return createBluetoothPrinter();
  return unsupportedPrinter();
}
