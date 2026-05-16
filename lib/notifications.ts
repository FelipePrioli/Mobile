import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import { Platform } from 'react-native';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

export async function registerForPushNotifications() {
  if (Platform.OS === 'web') {
    return null;
  }

  if (!Device.isDevice) {
    return null;
  }

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;

  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }

  if (finalStatus !== 'granted') {
    return null;
  }

  return true;
}

export async function scheduleMaintenanceNotification(
  maintenanceType: string,
  vehicleName: string,
  dueDate: Date,
  alertType: '1_month' | '1_week' | '1_day_morning' | '1_day_evening',
  maintenanceId: string
) {
  if (Platform.OS === 'web') {
    return null;
  }

  const now = new Date();
  let triggerDate = new Date(dueDate);

  switch (alertType) {
    case '1_month':
      triggerDate.setMonth(triggerDate.getMonth() - 1);
      break;
    case '1_week':
      triggerDate.setDate(triggerDate.getDate() - 7);
      break;
    case '1_day_morning':
      triggerDate.setDate(triggerDate.getDate() - 1);
      triggerDate.setHours(9, 0, 0, 0);
      break;
    case '1_day_evening':
      triggerDate.setDate(triggerDate.getDate() - 1);
      triggerDate.setHours(20, 0, 0, 0);
      break;
  }

  if (triggerDate <= now) {
    return null;
  }

  const trigger = triggerDate;

  let title = '';
  let body = '';

  switch (alertType) {
    case '1_month':
      title = 'Manutenção em 1 mês';
      body = `${maintenanceType} do ${vehicleName} será necessária em breve`;
      break;
    case '1_week':
      title = 'Manutenção em 1 semana';
      body = `${maintenanceType} do ${vehicleName} está próxima`;
      break;
    case '1_day_morning':
      title = 'Manutenção amanhã!';
      body = `Não esqueça: ${maintenanceType} do ${vehicleName} é amanhã`;
      break;
    case '1_day_evening':
      title = 'Lembrete: Manutenção amanhã';
      body = `${maintenanceType} do ${vehicleName} programada para amanhã`;
      break;
  }

  try {
    const notificationId = await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        data: {
          maintenanceId,
          alertType,
          type: 'maintenance_reminder',
        },
        sound: true,
      },
      trigger,
    });

    return notificationId;
  } catch (error) {
    console.error('Error scheduling notification:', error);
    return null;
  }
}

export async function cancelNotification(notificationId: string) {
  try {
    await Notifications.cancelScheduledNotificationAsync(notificationId);
  } catch (error) {
    console.error('Error canceling notification:', error);
  }
}

export async function cancelAllNotifications() {
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
  } catch (error) {
    console.error('Error canceling all notifications:', error);
  }
}

export async function getAllScheduledNotifications() {
  try {
    return await Notifications.getAllScheduledNotificationsAsync();
  } catch (error) {
    console.error('Error getting scheduled notifications:', error);
    return [];
  }
}
