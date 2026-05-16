import { useEffect, useState, useRef } from 'react';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { supabase } from '@/lib/supabase';
import { registerForPushNotifications, scheduleMaintenanceNotification } from '@/lib/notifications';
import { useAuth } from '@/contexts/AuthContext';

export function useNotifications() {
  const { user } = useAuth();
  const [permissionGranted, setPermissionGranted] = useState(false);
  const notificationListener = useRef<Notifications.Subscription>();
  const responseListener = useRef<Notifications.Subscription>();

  useEffect(() => {
    if (Platform.OS === 'web' || !user) {
      return;
    }

    registerForPushNotifications().then(granted => {
      if (granted) {
        setPermissionGranted(true);
        schedulePendingNotifications();
      }
    });

    notificationListener.current = Notifications.addNotificationReceivedListener(notification => {
      console.log('Notification received:', notification);
    });

    responseListener.current = Notifications.addNotificationResponseReceivedListener(response => {
      console.log('Notification response:', response);
    });

    return () => {
      if (notificationListener.current) {
        Notifications.removeNotificationSubscription(notificationListener.current);
      }
      if (responseListener.current) {
        Notifications.removeNotificationSubscription(responseListener.current);
      }
    };
  }, [user]);

  const schedulePendingNotifications = async () => {
    if (!user) return;

    try {
      const { data: pendingNotifications } = await supabase
        .from('maintenance_notifications')
        .select(`
          id,
          maintenance_record_id,
          alert_type,
          scheduled_date,
          notification_id,
          maintenance_records (
            type,
            next_due_date,
            vehicle_id,
            vehicles (
              make,
              model
            )
          )
        `)
        .eq('user_id', user.id)
        .is('sent_at', null)
        .gte('scheduled_date', new Date().toISOString());

      if (!pendingNotifications) return;

      for (const notif of pendingNotifications) {
        if (notif.notification_id) continue;

        const maintenanceRecord = notif.maintenance_records as any;
        if (!maintenanceRecord || !maintenanceRecord.next_due_date) continue;

        const vehicle = maintenanceRecord.vehicles as any;
        const vehicleName = vehicle ? `${vehicle.make} ${vehicle.model}` : 'seu veículo';

        const notificationId = await scheduleMaintenanceNotification(
          maintenanceRecord.type,
          vehicleName,
          new Date(maintenanceRecord.next_due_date),
          notif.alert_type,
          notif.maintenance_record_id
        );

        if (notificationId) {
          await supabase
            .from('maintenance_notifications')
            .update({ notification_id: notificationId })
            .eq('id', notif.id);
        }
      }
    } catch (error) {
      console.error('Error scheduling notifications:', error);
    }
  };

  const refreshNotifications = () => {
    if (permissionGranted) {
      schedulePendingNotifications();
    }
  };

  return {
    permissionGranted,
    refreshNotifications,
  };
}
