import { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, ActivityIndicator, Modal, TextInput, Alert } from 'react-native';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { useRealtimeSync } from '@/hooks/useRealtimeSync';
import { Car, Receipt, Wrench, TrendingUp, Gauge, X, ChevronUp, ChevronDown } from 'lucide-react-native';

function formatMileage(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  return parseInt(digits, 10).toLocaleString('pt-BR');
}

function parseMileage(formatted: string): number {
  const digits = formatted.replace(/\D/g, '');
  return digits ? parseInt(digits, 10) : 0;
}

type DashboardStats = {
  vehiclesCount: number;
  totalExpenses: number;
  upcomingMaintenance: number;
  thisMonthExpenses: number;
};

type Vehicle = {
  id: string;
  make: string;
  model: string;
  current_mileage: number;
};

type MaintenanceAlert = {
  id: string;
  type: string;
  vehicle_name: string;
  next_due_date?: string;
  next_due_mileage?: number;
};

export default function Dashboard() {
  const { user } = useAuth();
  const [stats, setStats] = useState<DashboardStats>({
    vehiclesCount: 0,
    totalExpenses: 0,
    upcomingMaintenance: 0,
    thisMonthExpenses: 0,
  });
  const [loading, setLoading] = useState(true);
  const [kmModalVisible, setKmModalVisible] = useState(false);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState('');
  const [kmReading, setKmReading] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [maintenanceAlerts, setMaintenanceAlerts] = useState<MaintenanceAlert[]>([]);

  useEffect(() => {
    loadDashboardData();
  }, []);

  const reload = useCallback(() => {
    loadDashboardData();
  }, [user?.id]);

  useRealtimeSync(
    ['vehicles', 'expenses', 'maintenance_records', 'mileage_logs'],
    user?.id,
    reload,
  );

  const loadDashboardData = async () => {
    if (!user) return;

    try {
      const [vehiclesResult, expensesResult, maintenanceResult, vehiclesList] = await Promise.all([
        supabase.from('vehicles').select('*', { count: 'exact', head: true }).eq('user_id', user.id),
        supabase.from('expenses').select('amount').eq('user_id', user.id),
        supabase
          .from('maintenance_records')
          .select('*')
          .eq('user_id', user.id)
          .eq('status', 'pending'),
        supabase.from('vehicles').select('id, make, model, current_mileage').eq('user_id', user.id)
      ]);

      const totalExpenses = expensesResult.data?.reduce((sum, expense) => sum + Number(expense.amount), 0) || 0;

      const currentMonth = new Date().getMonth();
      const currentYear = new Date().getFullYear();
      const { data: monthExpenses } = await supabase
        .from('expenses')
        .select('amount')
        .eq('user_id', user.id)
        .gte('date', `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-01`)
        .lt('date', `${currentYear}-${String(currentMonth + 2).padStart(2, '0')}-01`);

      const thisMonthExpenses = monthExpenses?.reduce((sum, expense) => sum + Number(expense.amount), 0) || 0;

      setStats({
        vehiclesCount: vehiclesResult.count || 0,
        totalExpenses,
        upcomingMaintenance: maintenanceResult.data?.length || 0,
        thisMonthExpenses,
      });

      setVehicles(vehiclesList.data || []);
      if (vehiclesList.data && vehiclesList.data.length > 0) {
        setSelectedVehicleId(vehiclesList.data[0].id);
      }

      const { data: pendingMaintenance } = await supabase
        .from('maintenance_records')
        .select('id, type, vehicle_id, next_due_date, next_due_mileage')
        .eq('user_id', user.id)
        .or('status.eq.pending,next_due_date.not.is.null')
        .order('next_due_date', { ascending: true });

      if (pendingMaintenance) {
        const alerts = pendingMaintenance.map(record => {
          const vehicle = vehiclesList.data?.find(v => v.id === record.vehicle_id);
          return {
            id: record.id,
            type: record.type,
            vehicle_name: vehicle ? `${vehicle.make} ${vehicle.model}` : 'Veículo',
            next_due_date: record.next_due_date,
            next_due_mileage: record.next_due_mileage,
          };
        });
        setMaintenanceAlerts(alerts.slice(0, 3));
      }
    } catch (error) {
      console.error('Error loading dashboard:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenKmModal = () => {
    if (vehicles.length === 0) {
      Alert.alert('Atenção', 'Adicione um veículo primeiro');
      return;
    }
    const currentVehicle = vehicles.find((v) => v.id === selectedVehicleId) || vehicles[0];
    setSelectedVehicleId(currentVehicle.id);
    setKmReading(formatMileage(currentVehicle.current_mileage.toString()));
    setNotes('');
    setKmModalVisible(true);
  };

  const handleSelectVehicle = (vehicleId: string) => {
    setSelectedVehicleId(vehicleId);
    const v = vehicles.find((x) => x.id === vehicleId);
    if (v) {
      setKmReading(formatMileage(v.current_mileage.toString()));
    }
  };

  const getMinKm = () => {
    const v = vehicles.find((x) => x.id === selectedVehicleId);
    return v ? v.current_mileage : 0;
  };

  const adjustKm = (delta: number) => {
    const current = parseMileage(kmReading);
    const min = getMinKm();
    const next = Math.max(min, current + delta);
    setKmReading(formatMileage(next.toString()));
  };

  const handleSaveKmReading = async () => {
    if (!selectedVehicleId || !kmReading) {
      Alert.alert('Atenção', 'Selecione um veículo e informe a quilometragem');
      return;
    }

    const reading = parseMileage(kmReading);
    if (isNaN(reading) || reading < 0) {
      Alert.alert('Atenção', 'Quilometragem inválida');
      return;
    }

    const selectedVehicle = vehicles.find(v => v.id === selectedVehicleId);
    if (selectedVehicle && reading < selectedVehicle.current_mileage) {
      Alert.alert('Atenção', `A quilometragem deve ser maior que ${selectedVehicle.current_mileage} km`);
      return;
    }

    try {
      setSaving(true);
      const { error } = await supabase.from('mileage_logs').insert({
        user_id: user?.id,
        vehicle_id: selectedVehicleId,
        mileage: reading,
        date: new Date().toISOString().split('T')[0],
        notes: notes.trim() || null,
      });

      if (error) throw error;

      Alert.alert('Sucesso', 'Quilometragem registrada!');
      setKmModalVisible(false);
      loadDashboardData();
    } catch (error) {
      console.error('Error saving mileage:', error);
      Alert.alert('Erro', 'Não foi possível registrar a quilometragem');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#007AFF" />
      </View>
    );
  }

  return (
    <ScrollView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.greeting}>Olá!</Text>
        <Text style={styles.subGreeting}>Bem-vindo ao Drivefy</Text>
      </View>

      <View style={styles.statsGrid}>
        <View style={[styles.statCard, styles.primaryCard]}>
          <View style={styles.statIconContainer}>
            <Car size={28} color="#007AFF" />
          </View>
          <Text style={styles.statValue}>{stats.vehiclesCount}</Text>
          <Text style={styles.statLabel}>Veículos</Text>
        </View>

        <View style={[styles.statCard, styles.secondaryCard]}>
          <View style={styles.statIconContainer}>
            <Receipt size={28} color="#34C759" />
          </View>
          <Text style={styles.statValue}>R$ {stats.totalExpenses.toFixed(2)}</Text>
          <Text style={styles.statLabel}>Total Gasto</Text>
        </View>

        <View style={[styles.statCard, styles.tertiaryCard]}>
          <View style={styles.statIconContainer}>
            <Wrench size={28} color="#FF9500" />
          </View>
          <Text style={styles.statValue}>{stats.upcomingMaintenance}</Text>
          <Text style={styles.statLabel}>Manutenções Pendentes</Text>
        </View>

        <View style={[styles.statCard, styles.quaternaryCard]}>
          <View style={styles.statIconContainer}>
            <TrendingUp size={28} color="#5856D6" />
          </View>
          <Text style={styles.statValue}>R$ {stats.thisMonthExpenses.toFixed(2)}</Text>
          <Text style={styles.statLabel}>Este Mês</Text>
        </View>
      </View>

      {maintenanceAlerts.length > 0 && (
        <View style={styles.alertsSection}>
          <Text style={styles.sectionTitle}>Manutenções Pendentes</Text>
          {maintenanceAlerts.map((alert) => (
            <View key={alert.id} style={styles.alertCard}>
              <View style={styles.alertIcon}>
                <Wrench size={20} color="#FF9500" />
              </View>
              <View style={styles.alertContent}>
                <Text style={styles.alertTitle}>{alert.type.replace(/_/g, ' ')}</Text>
                <Text style={styles.alertSubtitle}>{alert.vehicle_name}</Text>
                {alert.next_due_date && (
                  <Text style={styles.alertDate}>
                    Próxima: {new Date(alert.next_due_date).toLocaleDateString('pt-BR')}
                  </Text>
                )}
                {alert.next_due_mileage && (
                  <Text style={styles.alertMileage}>
                    {alert.next_due_mileage.toLocaleString()} km
                  </Text>
                )}
              </View>
            </View>
          ))}
        </View>
      )}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Ações Rápidas</Text>

        <TouchableOpacity style={styles.actionCard} onPress={handleOpenKmModal}>
          <View style={styles.actionIcon}>
            <Gauge size={24} color="#007AFF" />
          </View>
          <View style={styles.actionContent}>
            <Text style={styles.actionTitle}>Registrar KM</Text>
            <Text style={styles.actionSubtitle}>Atualize a quilometragem do veículo</Text>
          </View>
        </TouchableOpacity>

        <TouchableOpacity style={styles.actionCard}>
          <View style={styles.actionIcon}>
            <Receipt size={24} color="#007AFF" />
          </View>
          <View style={styles.actionContent}>
            <Text style={styles.actionTitle}>Adicionar Despesa</Text>
            <Text style={styles.actionSubtitle}>Registre combustível, pedágio ou outras despesas</Text>
          </View>
        </TouchableOpacity>

        <TouchableOpacity style={styles.actionCard}>
          <View style={styles.actionIcon}>
            <Wrench size={24} color="#007AFF" />
          </View>
          <View style={styles.actionContent}>
            <Text style={styles.actionTitle}>Agendar Manutenção</Text>
            <Text style={styles.actionSubtitle}>Programe a próxima revisão do seu veículo</Text>
          </View>
        </TouchableOpacity>
      </View>

      <Modal
        visible={kmModalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setKmModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Registrar Quilometragem</Text>
              <TouchableOpacity onPress={() => setKmModalVisible(false)}>
                <X size={24} color="#000" />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.modalForm}>
              <Text style={styles.inputLabel}>Veículo *</Text>
              <View style={styles.pickerContainer}>
                {vehicles.map((vehicle) => (
                  <TouchableOpacity
                    key={vehicle.id}
                    style={[
                      styles.pickerOption,
                      selectedVehicleId === vehicle.id && styles.pickerOptionSelected
                    ]}
                    onPress={() => handleSelectVehicle(vehicle.id)}
                  >
                    <Text style={[
                      styles.pickerOptionText,
                      selectedVehicleId === vehicle.id && styles.pickerOptionTextSelected
                    ]}>
                      {vehicle.make} {vehicle.model}
                    </Text>
                    <Text style={[
                      styles.pickerOptionSubtext,
                      selectedVehicleId === vehicle.id && styles.pickerOptionTextSelected
                    ]}>
                      {vehicle.current_mileage.toLocaleString()} km
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.inputLabel}>Quilometragem Atual (KM) *</Text>
              <View style={styles.stepperRow}>
                <TextInput
                  style={[styles.input, styles.stepperInput]}
                  value={kmReading}
                  onChangeText={(text) => {
                    const min = getMinKm();
                    const parsed = parseMileage(text);
                    const clamped = text === '' ? '' : formatMileage(Math.max(min, parsed).toString());
                    setKmReading(clamped);
                  }}
                  placeholder="Ex: 52.000"
                  keyboardType="numeric"
                  placeholderTextColor="#8E8E93"
                />
                <View style={styles.stepperButtons}>
                  <TouchableOpacity
                    style={styles.stepperBtn}
                    onPress={() => adjustKm(100)}
                    activeOpacity={0.7}
                  >
                    <ChevronUp size={18} color="#007AFF" />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.stepperBtn}
                    onPress={() => adjustKm(-100)}
                    activeOpacity={0.7}
                  >
                    <ChevronDown size={18} color="#007AFF" />
                  </TouchableOpacity>
                </View>
              </View>

              <Text style={styles.inputLabel}>Observações</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                value={notes}
                onChangeText={setNotes}
                placeholder="Adicione notas opcionais"
                multiline
                numberOfLines={3}
                placeholderTextColor="#8E8E93"
              />
            </ScrollView>

            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={[styles.modalButton, styles.cancelButton]}
                onPress={() => setKmModalVisible(false)}
                disabled={saving}
              >
                <Text style={styles.cancelButtonText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, styles.saveButton]}
                onPress={handleSaveKmReading}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.saveButtonText}>Registrar</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F5F5',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F5F5F5',
  },
  header: {
    padding: 20,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E5EA',
  },
  greeting: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#000',
  },
  subGreeting: {
    fontSize: 16,
    color: '#666',
    marginTop: 4,
  },
  statsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: 12,
    gap: 12,
  },
  statCard: {
    width: '48%',
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  primaryCard: {
    borderLeftWidth: 4,
    borderLeftColor: '#007AFF',
  },
  secondaryCard: {
    borderLeftWidth: 4,
    borderLeftColor: '#34C759',
  },
  tertiaryCard: {
    borderLeftWidth: 4,
    borderLeftColor: '#FF9500',
  },
  quaternaryCard: {
    borderLeftWidth: 4,
    borderLeftColor: '#5856D6',
  },
  statIconContainer: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#F5F5F5',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  statValue: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#000',
    marginBottom: 4,
  },
  statLabel: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
  },
  section: {
    padding: 20,
  },
  alertsSection: {
    padding: 20,
    paddingTop: 0,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#000',
    marginBottom: 16,
  },
  alertCard: {
    flexDirection: 'row',
    backgroundColor: '#FFF8E1',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderLeftWidth: 4,
    borderLeftColor: '#FF9500',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  alertIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFE0B2',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  alertContent: {
    flex: 1,
  },
  alertTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#000',
    marginBottom: 4,
    textTransform: 'capitalize',
  },
  alertSubtitle: {
    fontSize: 14,
    color: '#666',
    marginBottom: 4,
  },
  alertDate: {
    fontSize: 13,
    color: '#FF9500',
    fontWeight: '600',
  },
  alertMileage: {
    fontSize: 13,
    color: '#666',
  },
  actionCard: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  actionIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#E3F2FD',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 16,
  },
  actionContent: {
    flex: 1,
  },
  actionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#000',
    marginBottom: 4,
  },
  actionSubtitle: {
    fontSize: 14,
    color: '#666',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '80%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E5EA',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#000',
  },
  modalForm: {
    padding: 20,
  },
  inputLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#000',
    marginBottom: 8,
    marginTop: 12,
  },
  input: {
    borderWidth: 1,
    borderColor: '#E0E0E0',
    borderRadius: 8,
    padding: 12,
    fontSize: 16,
    backgroundColor: '#F9F9F9',
    color: '#000',
  },
  textArea: {
    height: 80,
    textAlignVertical: 'top',
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 8,
  },
  stepperInput: {
    flex: 1,
  },
  stepperButtons: {
    flexDirection: 'column',
    justifyContent: 'space-between',
  },
  stepperBtn: {
    backgroundColor: '#F2F2F7',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 36,
    flex: 1,
    marginVertical: 2,
  },
  pickerContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  pickerOption: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: '#F5F5F5',
    borderWidth: 2,
    borderColor: '#E0E0E0',
    minWidth: '48%',
  },
  pickerOptionSelected: {
    backgroundColor: '#007AFF',
    borderColor: '#007AFF',
  },
  pickerOptionText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#000',
  },
  pickerOptionSubtext: {
    fontSize: 12,
    color: '#666',
    marginTop: 2,
  },
  pickerOptionTextSelected: {
    color: '#fff',
  },
  modalFooter: {
    flexDirection: 'row',
    padding: 20,
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: '#E5E5EA',
  },
  modalButton: {
    flex: 1,
    padding: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  cancelButton: {
    backgroundColor: '#F5F5F5',
  },
  cancelButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#000',
  },
  saveButton: {
    backgroundColor: '#007AFF',
  },
  saveButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#fff',
  },
});
