import { View, Text, StyleSheet, TouchableOpacity, Alert, ScrollView, Platform } from 'react-native';
import { router } from 'expo-router';
import { useAuth } from '@/contexts/AuthContext';
import { User, LogOut, Car, Receipt, Wrench, Mail, Bell } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useNotifications } from '@/hooks/useNotifications';
import { registerForPushNotifications } from '@/lib/notifications';

type UserStats = {
  vehiclesCount: number;
  expensesCount: number;
  maintenanceCount: number;
};

export default function Profile() {
  const { user, signOut } = useAuth();
  const { permissionGranted, refreshNotifications } = useNotifications();
  const [stats, setStats] = useState<UserStats>({
    vehiclesCount: 0,
    expensesCount: 0,
    maintenanceCount: 0,
  });
  const [signingOut, setSigningOut] = useState(false);
  const [scheduledNotifications, setScheduledNotifications] = useState(0);

  useEffect(() => {
    loadStats();
  }, []);

  const loadStats = async () => {
    if (!user) return;

    try {
      const [vehiclesResult, expensesResult, maintenanceResult, notificationsResult] = await Promise.all([
        supabase.from('vehicles').select('*', { count: 'exact', head: true }).eq('user_id', user.id),
        supabase.from('expenses').select('*', { count: 'exact', head: true }).eq('user_id', user.id),
        supabase.from('maintenance_records').select('*', { count: 'exact', head: true }).eq('user_id', user.id),
        supabase.from('maintenance_notifications').select('*', { count: 'exact', head: true })
          .eq('user_id', user.id)
          .is('sent_at', null)
          .gte('scheduled_date', new Date().toISOString()),
      ]);

      setStats({
        vehiclesCount: vehiclesResult.count || 0,
        expensesCount: expensesResult.count || 0,
        maintenanceCount: maintenanceResult.count || 0,
      });

      setScheduledNotifications(notificationsResult.count || 0);
    } catch (error) {
      console.error('Error loading stats:', error);
    }
  };

  const handleEnableNotifications = async () => {
    const granted = await registerForPushNotifications();
    if (granted) {
      Alert.alert('Sucesso', 'Notificações ativadas com sucesso!');
      refreshNotifications();
      loadStats();
    } else {
      Alert.alert('Atenção', 'Permissão de notificações negada. Ative nas configurações do dispositivo.');
    }
  };

  const performSignOut = async () => {
    try {
      setSigningOut(true);
      await signOut();
      router.replace('/auth');
    } catch (error) {
      console.error('Error signing out:', error);
      setSigningOut(false);
      if (Platform.OS === 'web') {
        window.alert('Não foi possível sair da conta');
      } else {
        Alert.alert('Erro', 'Não foi possível sair da conta');
      }
    }
  };

  const handleSignOut = () => {
    if (Platform.OS === 'web') {
      const confirmed = window.confirm('Tem certeza que deseja sair da sua conta?');
      if (confirmed) {
        performSignOut();
      }
      return;
    }

    Alert.alert('Sair', 'Tem certeza que deseja sair da sua conta?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Sair', style: 'destructive', onPress: performSignOut },
    ]);
  };

  return (
    <ScrollView style={styles.container}>
      <View style={styles.header}>
        <View style={styles.avatarContainer}>
          <User size={48} color="#007AFF" />
        </View>
        <Text style={styles.email}>{user?.email}</Text>
      </View>

      <View style={styles.statsContainer}>
        <View style={styles.statCard}>
          <View style={styles.statIcon}>
            <Car size={24} color="#007AFF" />
          </View>
          <Text style={styles.statValue}>{stats.vehiclesCount}</Text>
          <Text style={styles.statLabel}>Veículos</Text>
        </View>

        <View style={styles.statCard}>
          <View style={styles.statIcon}>
            <Receipt size={24} color="#34C759" />
          </View>
          <Text style={styles.statValue}>{stats.expensesCount}</Text>
          <Text style={styles.statLabel}>Despesas</Text>
        </View>

        <View style={styles.statCard}>
          <View style={styles.statIcon}>
            <Wrench size={24} color="#FF9500" />
          </View>
          <Text style={styles.statValue}>{stats.maintenanceCount}</Text>
          <Text style={styles.statLabel}>Manutenções</Text>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Informações da Conta</Text>

        <View style={styles.infoCard}>
          <View style={styles.infoRow}>
            <View style={styles.infoIcon}>
              <Mail size={20} color="#007AFF" />
            </View>
            <View style={styles.infoContent}>
              <Text style={styles.infoLabel}>Email</Text>
              <Text style={styles.infoValue}>{user?.email}</Text>
            </View>
          </View>

        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Notificações</Text>
        <View style={styles.notificationCard}>
          <View style={styles.notificationHeader}>
            <View style={styles.notificationIcon}>
              <Bell size={24} color={permissionGranted ? '#34C759' : '#FF9500'} />
            </View>
            <View style={styles.notificationContent}>
              <Text style={styles.notificationTitle}>
                {permissionGranted ? 'Notificações Ativadas' : 'Ativar Notificações'}
              </Text>
              <Text style={styles.notificationSubtitle}>
                {permissionGranted
                  ? `${scheduledNotifications} notificações agendadas`
                  : 'Receba alertas sobre manutenções'}
              </Text>
            </View>
          </View>
          {!permissionGranted && (
            <TouchableOpacity
              style={styles.enableButton}
              onPress={handleEnableNotifications}
            >
              <Text style={styles.enableButtonText}>Ativar</Text>
            </TouchableOpacity>
          )}
          {permissionGranted && (
            <Text style={styles.notificationInfo}>
              Você receberá alertas 1 mês, 1 semana e 1 dia antes das manutenções programadas.
            </Text>
          )}
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Sobre o Drivefy</Text>
        <View style={styles.aboutCard}>
          <Text style={styles.aboutText}>
            Drivefy é seu assistente pessoal para gerenciamento de veículos.
            Acompanhe despesas, manutenções e mantenha seus veículos em perfeito estado.
          </Text>
          <Text style={styles.version}>Versão 1.0.0</Text>
        </View>
      </View>

      <View style={styles.section}>
        <TouchableOpacity
          style={[styles.signOutButton, signingOut && styles.signOutButtonDisabled]}
          onPress={handleSignOut}
          disabled={signingOut}
        >
          <LogOut size={20} color="#FF3B30" />
          <Text style={styles.signOutText}>
            {signingOut ? 'Saindo...' : 'Sair da Conta'}
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.footer}>
        <Text style={styles.footerText}>Drivefy</Text>
        <Text style={styles.footerSubtext}>Gerenciamento de Veículos Simplificado</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F5F5',
  },
  header: {
    backgroundColor: '#fff',
    alignItems: 'center',
    paddingVertical: 32,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E5EA',
  },
  avatarContainer: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: '#E3F2FD',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  email: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#000',
    marginBottom: 4,
  },
  userId: {
    fontSize: 14,
    color: '#666',
  },
  statsContainer: {
    flexDirection: 'row',
    padding: 16,
    gap: 12,
  },
  statCard: {
    flex: 1,
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  statIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#F5F5F5',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  statValue: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#000',
    marginBottom: 4,
  },
  statLabel: {
    fontSize: 12,
    color: '#666',
    textAlign: 'center',
  },
  section: {
    padding: 20,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#000',
    marginBottom: 12,
  },
  infoCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
  },
  infoIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#E3F2FD',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  infoContent: {
    flex: 1,
  },
  infoLabel: {
    fontSize: 14,
    color: '#666',
    marginBottom: 4,
  },
  infoValue: {
    fontSize: 16,
    color: '#000',
  },
  divider: {
    height: 1,
    backgroundColor: '#E5E5EA',
    marginVertical: 8,
  },
  notificationCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  notificationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  notificationIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#F5F5F5',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  notificationContent: {
    flex: 1,
  },
  notificationTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#000',
    marginBottom: 4,
  },
  notificationSubtitle: {
    fontSize: 14,
    color: '#666',
  },
  notificationInfo: {
    fontSize: 14,
    color: '#666',
    lineHeight: 20,
    marginTop: 8,
  },
  enableButton: {
    backgroundColor: '#007AFF',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 8,
  },
  enableButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#fff',
  },
  aboutCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  aboutText: {
    fontSize: 16,
    color: '#666',
    lineHeight: 24,
    marginBottom: 16,
  },
  version: {
    fontSize: 14,
    color: '#999',
  },
  signOutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
    padding: 16,
    borderRadius: 12,
    gap: 12,
    borderWidth: 1,
    borderColor: '#FF3B30',
  },
  signOutButtonDisabled: {
    opacity: 0.5,
  },
  signOutText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FF3B30',
  },
  footer: {
    alignItems: 'center',
    paddingVertical: 32,
  },
  footerText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#007AFF',
    marginBottom: 4,
  },
  footerSubtext: {
    fontSize: 14,
    color: '#666',
  },
});
