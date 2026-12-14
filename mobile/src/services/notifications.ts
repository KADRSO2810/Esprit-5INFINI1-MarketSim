import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { formatDisplaySymbol, formatPrice } from '../utils/format';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

let channelReady = false;

export async function ensureNotificationPermissions(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    if (Platform.OS === 'android' && !channelReady) {
      await Notifications.setNotificationChannelAsync('marketsim-alerts', {
        name: 'Alertes Marché & Ordres',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 220, 120, 220],
        lightColor: '#38BDF8',
      });
      channelReady = true;
    }

    const current = await Notifications.getPermissionsAsync();
    if (current.status === 'granted') return true;
    const requested = await Notifications.requestPermissionsAsync();
    return requested.status === 'granted';
  } catch {
    return false;
  }
}

export async function sendPriceAlertNotification(
  symbol: string,
  direction: 'ABOVE' | 'BELOW',
  targetPrice: number,
  currentPrice: number
): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const granted = await ensureNotificationPermissions();
    if (!granted) return;

    const arrow = direction === 'ABOVE' ? 'au-dessus de' : 'en dessous de';
    const title = `Alerte Prix · ${formatDisplaySymbol(symbol)}`;
    const body = `${formatDisplaySymbol(symbol)} est passé ${arrow} ${formatPrice(targetPrice)} (cours actuel : ${formatPrice(currentPrice)}).`;

    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: true,
        data: { symbol, targetPrice, currentPrice },
      },
      trigger: null,
    });
  } catch {
    // non-fatal
  }
}

export async function sendTradeNotification(title: string, body: string): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const granted = await ensureNotificationPermissions();
    if (!granted) return;

    await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: true,
      },
      trigger: null,
    });
  } catch {
    // non-fatal
  }
}
