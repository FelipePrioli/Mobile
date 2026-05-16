import { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, TextInput, Modal, Alert, ActivityIndicator } from 'react-native';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { useRealtimeSync } from '@/hooks/useRealtimeSync';
import { Wrench, Plus, Eye, X, Calendar, CircleAlert as AlertCircle, ChevronUp, ChevronDown } from 'lucide-react-native';
import { useNotifications } from '@/hooks/useNotifications';
import DateInput from '@/components/DateInput';

type MaintenanceRecord = {
  id: string;
  vehicle_id: string;
  type: string;
  date: string;
  mileage: number;
  cost: number;
  description: string;
  status: string;
  next_due_date?: string;
  next_due_mileage?: number;
};

type Vehicle = {
  id: string;
  make: string;
  model: string;
  current_mileage: number;
};

function formatCurrencyInput(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  const value = parseInt(digits, 10) / 100;
  return value.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function parseCurrency(formatted: string): number {
  if (!formatted) return 0;
  const normalized = formatted.replace(/\./g, '').replace(',', '.');
  const n = parseFloat(normalized);
  return isNaN(n) ? 0 : n;
}

function formatMileage(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  return parseInt(digits, 10).toLocaleString('pt-BR');
}

function parseMileage(formatted: string): number {
  const digits = formatted.replace(/\D/g, '');
  return digits ? parseInt(digits, 10) : 0;
}

const MAINTENANCE_TYPES = [
  { value: 'oil_change', label: 'Troca de Óleo' },
  { value: 'tire_rotation', label: 'Rodízio de Pneus' },
  { value: 'brake_service', label: 'Manutenção de Freios' },
  { value: 'filter_change', label: 'Troca de Filtros' },
  { value: 'alignment', label: 'Alinhamento' },
  { value: 'balancing', label: 'Balanceamento' },
  { value: 'battery', label: 'Bateria' },
  { value: 'inspection', label: 'Inspeção' },
  { value: 'repair', label: 'Reparo' },
  { value: 'other', label: 'Outros' },
];

export default function Maintenance() {
  const { user } = useAuth();
  const { refreshNotifications } = useNotifications();
  const [records, setRecords] = useState<MaintenanceRecord[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalVisible, setModalVisible] = useState(false);
  const [viewModalVisible, setViewModalVisible] = useState(false);
  const [viewingRecord, setViewingRecord] = useState<MaintenanceRecord | null>(null);
  const [formData, setFormData] = useState({
    vehicle_id: '',
    type: 'oil_change',
    date: new Date().toISOString().split('T')[0],
    mileage: '',
    cost: '',
    description: '',
    status: 'completed',
    next_due_date: '',
    next_due_mileage: '',
  });

  useEffect(() => {
    loadData();
  }, []);

  const reload = useCallback(() => {
    loadData();
  }, [user?.id]);

  useRealtimeSync(['maintenance_records', 'vehicles'], user?.id, reload);

  const loadData = async () => {
    if (!user) return;

    try {
      const [recordsResult, vehiclesResult] = await Promise.all([
        supabase
          .from('maintenance_records')
          .select('*')
          .eq('user_id', user.id)
          .order('date', { ascending: false }),
        supabase
          .from('vehicles')
          .select('id, make, model, current_mileage')
          .eq('user_id', user.id),
      ]);

      if (recordsResult.error) throw recordsResult.error;
      if (vehiclesResult.error) throw vehiclesResult.error;

      setRecords(recordsResult.data || []);
      setVehicles(vehiclesResult.data || []);
    } catch (error) {
      console.error('Error loading data:', error);
      Alert.alert('Erro', 'Não foi possível carregar os registros');
    } finally {
      setLoading(false);
    }
  };

  const openAddModal = () => {
    const firstVehicle = vehicles[0];
    setFormData({
      vehicle_id: firstVehicle ? firstVehicle.id : '',
      type: 'oil_change',
      date: new Date().toISOString().split('T')[0],
      mileage: firstVehicle ? formatMileage(firstVehicle.current_mileage.toString()) : '',
      cost: '',
      description: '',
      status: 'completed',
      next_due_date: '',
      next_due_mileage: '',
    });
    setModalVisible(true);
  };

  const openViewModal = (record: MaintenanceRecord) => {
    setViewingRecord(record);
    setViewModalVisible(true);
  };

  const getMinMileage = () => {
    const v = vehicles.find((x) => x.id === formData.vehicle_id);
    if (!v) return 0;
    return v.current_mileage;
  };

  const adjustMileage = (delta: number) => {
    const current = parseMileage(formData.mileage);
    const min = getMinMileage();
    const next = Math.max(min, current + delta);
    setFormData({ ...formData, mileage: formatMileage(next.toString()) });
  };

  const adjustNextMileage = (delta: number) => {
    const current = parseMileage(formData.next_due_mileage);
    const currentMileage = parseMileage(formData.mileage);
    const min = currentMileage + 1;
    const base = current || min;
    const next = Math.max(min, base + delta);
    setFormData({ ...formData, next_due_mileage: formatMileage(next.toString()) });
  };

  const selectVehicle = (vehicleId: string) => {
    const v = vehicles.find((x) => x.id === vehicleId);
    setFormData((prev) => ({
      ...prev,
      vehicle_id: vehicleId,
      mileage: v ? formatMileage(v.current_mileage.toString()) : prev.mileage,
    }));
  };

  const handleSave = async () => {
    if (!user || !formData.vehicle_id || !formData.mileage) {
      Alert.alert('Erro', 'Por favor, preencha os campos obrigatórios');
      return;
    }

    const mileage = parseMileage(formData.mileage);
    const cost = formData.cost ? parseCurrency(formData.cost) : 0;
    const nextDueMileage = formData.next_due_mileage ? parseMileage(formData.next_due_mileage) : null;

    if (isNaN(mileage) || mileage < 0) {
      Alert.alert('Erro', 'Quilometragem deve ser um número positivo');
      return;
    }

    const minMileage = getMinMileage();
    if (mileage < minMileage) {
      Alert.alert('Erro', `Quilometragem não pode ser menor que ${minMileage.toLocaleString('pt-BR')} km (KM atual do veículo)`);
      return;
    }

    if (isNaN(cost) || cost < 0) {
      Alert.alert('Erro', 'Custo não pode ser negativo');
      return;
    }

    if (nextDueMileage !== null && (isNaN(nextDueMileage) || nextDueMileage <= mileage)) {
      Alert.alert('Erro', 'Próxima quilometragem deve ser maior que a atual');
      return;
    }

    if (formData.next_due_date) {
      const nextDue = new Date(formData.next_due_date);
      const serviceDate = new Date(formData.date);
      if (nextDue <= serviceDate) {
        Alert.alert('Erro', 'Próxima data deve ser posterior à data do serviço');
        return;
      }
    }

    const recordData = {
      user_id: user.id,
      vehicle_id: formData.vehicle_id,
      type: formData.type,
      date: formData.date,
      mileage,
      cost,
      description: formData.description,
      status: formData.status,
      next_due_date: formData.next_due_date || null,
      next_due_mileage: nextDueMileage,
    };

    try {
      const { error } = await supabase
        .from('maintenance_records')
        .insert([recordData]);

      if (error) throw error;
      Alert.alert('Sucesso', 'Registro adicionado com sucesso');

      const vehicle = vehicles.find((v) => v.id === formData.vehicle_id);
      if (vehicle && mileage > vehicle.current_mileage) {
        const { error: vehicleError } = await supabase
          .from('vehicles')
          .update({ current_mileage: mileage })
          .eq('id', vehicle.id);

        if (vehicleError) throw vehicleError;
      }

      setModalVisible(false);
      loadData();

      setTimeout(() => {
        refreshNotifications();
      }, 1000);
    } catch (error) {
      console.error('Error saving record:', error);
      Alert.alert('Erro', 'Não foi possível salvar o registro');
    }
  };

  const getVehicleName = (vehicleId: string) => {
    const vehicle = vehicles.find(v => v.id === vehicleId);
    return vehicle ? `${vehicle.make} ${vehicle.model}` : 'Veículo não encontrado';
  };

  const getTypeLabel = (type: string) => {
    const typeObj = MAINTENANCE_TYPES.find(t => t.value === type);
    return typeObj ? typeObj.label : type;
  };

  const isPending = (record: MaintenanceRecord) => {
    return record.status === 'pending';
  };

  const isUpcoming = (record: MaintenanceRecord) => {
    if (!record.next_due_date) return false;
    const dueDate = new Date(record.next_due_date);
    const today = new Date();
    const diffDays = Math.ceil((dueDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
    return diffDays > 0 && diffDays <= 30;
  };

  const pendingRecords = records.filter(isPending);
  const completedRecords = records.filter(r => r.status === 'completed');

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#007AFF" />
      </View>
    );
  }

  if (vehicles.length === 0) {
    return (
      <View style={styles.emptyState}>
        <Wrench size={64} color="#C7C7CC" />
        <Text style={styles.emptyTitle}>Adicione um veículo primeiro</Text>
        <Text style={styles.emptySubtitle}>Você precisa cadastrar um veículo antes de adicionar registros</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView style={styles.scrollView}>
        {pendingRecords.length > 0 && (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <AlertCircle size={20} color="#FF9500" />
              <Text style={styles.sectionTitle}>Pendentes</Text>
            </View>
            {pendingRecords.map((record) => (
              <View key={record.id} style={[styles.recordCard, styles.pendingCard]}>
                <View style={styles.recordIcon}>
                  <Wrench size={24} color="#FF9500" />
                </View>
                <View style={styles.recordInfo}>
                  <Text style={styles.recordType}>{getTypeLabel(record.type)}</Text>
                  <Text style={styles.recordVehicle}>{getVehicleName(record.vehicle_id)}</Text>
                  <View style={styles.recordDetails}>
                    <Text style={styles.recordDetail}>
                      {record.mileage.toLocaleString()} km
                    </Text>
                    {record.next_due_date && (
                      <Text style={styles.recordDetail}>
                        Próxima: {new Date(record.next_due_date).toLocaleDateString('pt-BR')}
                      </Text>
                    )}
                  </View>
                </View>
                <View style={styles.recordRight}>
                  <View style={styles.recordActions}>
                    <TouchableOpacity
                      style={styles.actionButton}
                      onPress={() => openViewModal(record)}
                    >
                      <Eye size={16} color="#007AFF" />
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            ))}
          </View>
        )}

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Histórico</Text>
          {completedRecords.length === 0 ? (
            <View style={styles.emptySection}>
              <Text style={styles.emptySectionText}>Nenhum registro de manutenção</Text>
            </View>
          ) : (
            completedRecords.map((record) => (
              <View key={record.id} style={[
                styles.recordCard,
                isUpcoming(record) && styles.upcomingCard
              ]}>
                <View style={styles.recordIcon}>
                  <Wrench size={24} color="#007AFF" />
                </View>
                <View style={styles.recordInfo}>
                  <Text style={styles.recordType}>{getTypeLabel(record.type)}</Text>
                  <Text style={styles.recordVehicle}>{getVehicleName(record.vehicle_id)}</Text>
                  <View style={styles.recordDetails}>
                    <View style={styles.recordDate}>
                      <Calendar size={12} color="#666" />
                      <Text style={styles.recordDateText}>
                        {new Date(record.date).toLocaleDateString('pt-BR')}
                      </Text>
                    </View>
                    <Text style={styles.recordDetail}>
                      {record.mileage.toLocaleString()} km
                    </Text>
                  </View>
                  {record.description && (
                    <Text style={styles.recordDescription}>{record.description}</Text>
                  )}
                  {isUpcoming(record) && (
                    <View style={styles.upcomingBadge}>
                      <AlertCircle size={14} color="#FF9500" />
                      <Text style={styles.upcomingText}>
                        Próxima manutenção em breve
                      </Text>
                    </View>
                  )}
                </View>
                <View style={styles.recordRight}>
                  {record.cost > 0 && (
                    <Text style={styles.recordCost}>R$ {Number(record.cost).toFixed(2)}</Text>
                  )}
                  <View style={styles.recordActions}>
                    <TouchableOpacity
                      style={styles.actionButton}
                      onPress={() => openViewModal(record)}
                    >
                      <Eye size={16} color="#007AFF" />
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            ))
          )}
        </View>
      </ScrollView>

      <TouchableOpacity style={styles.fab} onPress={openAddModal}>
        <Plus size={28} color="#fff" />
      </TouchableOpacity>

      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                Adicionar Registro
              </Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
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
                      formData.vehicle_id === vehicle.id && styles.pickerOptionSelected
                    ]}
                    onPress={() => selectVehicle(vehicle.id)}
                  >
                    <Text style={[
                      styles.pickerOptionText,
                      formData.vehicle_id === vehicle.id && styles.pickerOptionTextSelected
                    ]}>
                      {vehicle.make} {vehicle.model}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.inputLabel}>Tipo *</Text>
              <View style={styles.pickerContainer}>
                {MAINTENANCE_TYPES.map((type) => (
                  <TouchableOpacity
                    key={type.value}
                    style={[
                      styles.pickerOption,
                      formData.type === type.value && styles.pickerOptionSelected
                    ]}
                    onPress={() => setFormData({ ...formData, type: type.value })}
                  >
                    <Text style={[
                      styles.pickerOptionText,
                      formData.type === type.value && styles.pickerOptionTextSelected
                    ]}>
                      {type.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.inputLabel}>Status *</Text>
              <View style={styles.pickerContainer}>
                <TouchableOpacity
                  style={[
                    styles.pickerOption,
                    formData.status === 'completed' && styles.pickerOptionSelected
                  ]}
                  onPress={() => setFormData({ ...formData, status: 'completed' })}
                >
                  <Text style={[
                    styles.pickerOptionText,
                    formData.status === 'completed' && styles.pickerOptionTextSelected
                  ]}>
                    Concluído
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.pickerOption,
                    formData.status === 'pending' && styles.pickerOptionSelected
                  ]}
                  onPress={() => setFormData({ ...formData, status: 'pending' })}
                >
                  <Text style={[
                    styles.pickerOptionText,
                    formData.status === 'pending' && styles.pickerOptionTextSelected
                  ]}>
                    Pendente
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.inputLabel}>Data *</Text>
              <DateInput
                value={formData.date}
                onChange={(text) => setFormData({ ...formData, date: text })}
              />

              <Text style={styles.inputLabel}>Quilometragem *</Text>
              <View style={styles.stepperRow}>
                <TextInput
                  style={[styles.input, styles.stepperInput]}
                  value={formData.mileage}
                  onChangeText={(text) => {
                    const min = getMinMileage();
                    const parsed = parseMileage(text);
                    const clamped = text === '' ? '' : formatMileage(Math.max(min, parsed).toString());
                    setFormData({ ...formData, mileage: clamped });
                  }}
                  placeholder="Ex: 50.000"
                  keyboardType="numeric"
                />
                <View style={styles.stepperButtons}>
                  <TouchableOpacity style={styles.stepperBtn} onPress={() => adjustMileage(100)} activeOpacity={0.7}>
                    <ChevronUp size={18} color="#007AFF" />
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.stepperBtn} onPress={() => adjustMileage(-100)} activeOpacity={0.7}>
                    <ChevronDown size={18} color="#007AFF" />
                  </TouchableOpacity>
                </View>
              </View>

              <Text style={styles.inputLabel}>Custo (R$)</Text>
              <TextInput
                style={styles.input}
                value={formData.cost}
                onChangeText={(text) => setFormData({ ...formData, cost: formatCurrencyInput(text) })}
                placeholder="0,00"
                keyboardType="decimal-pad"
              />

              <Text style={styles.inputLabel}>Descrição *</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                value={formData.description}
                onChangeText={(text) => setFormData({ ...formData, description: text })}
                placeholder="Descreva o serviço realizado"
                multiline
                numberOfLines={3}
              />

              <Text style={styles.inputLabel}>Próxima Data</Text>
              <DateInput
                value={formData.next_due_date}
                onChange={(text) => setFormData({ ...formData, next_due_date: text })}
              />

              <Text style={styles.inputLabel}>Próxima Quilometragem</Text>
              <View style={styles.stepperRow}>
                <TextInput
                  style={[styles.input, styles.stepperInput]}
                  value={formData.next_due_mileage}
                  onChangeText={(text) => setFormData({ ...formData, next_due_mileage: formatMileage(text) })}
                  placeholder="Ex: 55.000 (opcional)"
                  keyboardType="numeric"
                />
                <View style={styles.stepperButtons}>
                  <TouchableOpacity style={styles.stepperBtn} onPress={() => adjustNextMileage(100)} activeOpacity={0.7}>
                    <ChevronUp size={18} color="#007AFF" />
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.stepperBtn} onPress={() => adjustNextMileage(-100)} activeOpacity={0.7}>
                    <ChevronDown size={18} color="#007AFF" />
                  </TouchableOpacity>
                </View>
              </View>
            </ScrollView>

            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={[styles.modalButton, styles.cancelButton]}
                onPress={() => setModalVisible(false)}
              >
                <Text style={styles.cancelButtonText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modalButton, styles.saveButton]}
                onPress={handleSave}
              >
                <Text style={styles.saveButtonText}>Salvar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={viewModalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setViewModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Detalhes da Manutenção</Text>
              <TouchableOpacity onPress={() => setViewModalVisible(false)}>
                <X size={24} color="#000" />
              </TouchableOpacity>
            </View>

            {viewingRecord && (
              <ScrollView style={styles.modalForm}>
                <Text style={styles.detailLabel}>Veículo</Text>
                <Text style={styles.detailValue}>{getVehicleName(viewingRecord.vehicle_id)}</Text>

                <Text style={styles.detailLabel}>Tipo</Text>
                <Text style={styles.detailValue}>{getTypeLabel(viewingRecord.type)}</Text>

                <Text style={styles.detailLabel}>Status</Text>
                <Text style={styles.detailValue}>
                  {viewingRecord.status === 'pending' ? 'Pendente' : 'Concluído'}
                </Text>

                <Text style={styles.detailLabel}>Data</Text>
                <Text style={styles.detailValue}>
                  {new Date(viewingRecord.date).toLocaleDateString('pt-BR')}
                </Text>

                <Text style={styles.detailLabel}>Quilometragem</Text>
                <Text style={styles.detailValue}>
                  {viewingRecord.mileage.toLocaleString('pt-BR')} km
                </Text>

                <Text style={styles.detailLabel}>Custo</Text>
                <Text style={styles.detailValue}>
                  {viewingRecord.cost > 0
                    ? `R$ ${Number(viewingRecord.cost).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                    : '-'}
                </Text>

                <Text style={styles.detailLabel}>Descrição</Text>
                <Text style={styles.detailValue}>{viewingRecord.description || '-'}</Text>

                <Text style={styles.detailLabel}>Próxima Data</Text>
                <Text style={styles.detailValue}>
                  {viewingRecord.next_due_date
                    ? new Date(viewingRecord.next_due_date).toLocaleDateString('pt-BR')
                    : '-'}
                </Text>

                <Text style={styles.detailLabel}>Próxima Quilometragem</Text>
                <Text style={styles.detailValue}>
                  {viewingRecord.next_due_mileage
                    ? `${viewingRecord.next_due_mileage.toLocaleString('pt-BR')} km`
                    : '-'}
                </Text>
              </ScrollView>
            )}

            <View style={styles.modalFooter}>
              <TouchableOpacity
                style={[styles.modalButton, styles.saveButton]}
                onPress={() => setViewModalVisible(false)}
              >
                <Text style={styles.saveButtonText}>Fechar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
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
  scrollView: {
    flex: 1,
  },
  section: {
    padding: 16,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    gap: 8,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#000',
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 100,
    paddingHorizontal: 40,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#000',
    marginTop: 16,
  },
  emptySubtitle: {
    fontSize: 16,
    color: '#666',
    marginTop: 8,
    textAlign: 'center',
  },
  emptySection: {
    alignItems: 'center',
    padding: 40,
  },
  emptySectionText: {
    fontSize: 16,
    color: '#666',
  },
  recordCard: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  pendingCard: {
    borderLeftWidth: 4,
    borderLeftColor: '#FF9500',
  },
  upcomingCard: {
    borderLeftWidth: 4,
    borderLeftColor: '#FFD700',
  },
  recordIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#E3F2FD',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  recordInfo: {
    flex: 1,
  },
  recordType: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#000',
    marginBottom: 4,
  },
  recordVehicle: {
    fontSize: 14,
    color: '#666',
    marginBottom: 4,
  },
  recordDetails: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 4,
  },
  recordDate: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  recordDateText: {
    fontSize: 12,
    color: '#666',
  },
  recordDetail: {
    fontSize: 12,
    color: '#666',
  },
  recordDescription: {
    fontSize: 12,
    color: '#999',
    marginTop: 4,
  },
  upcomingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 8,
    paddingVertical: 4,
    paddingHorizontal: 8,
    backgroundColor: '#FFF3CD',
    borderRadius: 4,
    alignSelf: 'flex-start',
  },
  upcomingText: {
    fontSize: 12,
    color: '#FF9500',
    fontWeight: '600',
  },
  recordRight: {
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  recordCost: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#34C759',
    marginBottom: 8,
  },
  recordActions: {
    flexDirection: 'row',
    gap: 8,
  },
  actionButton: {
    padding: 4,
  },
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 20,
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#007AFF',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 5,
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
    maxHeight: '90%',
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
  },
  textArea: {
    height: 80,
    textAlignVertical: 'top',
  },
  detailLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#666',
    marginTop: 12,
    marginBottom: 4,
  },
  detailValue: {
    fontSize: 16,
    color: '#000',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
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
    gap: 4,
  },
  stepperBtn: {
    flex: 1,
    minWidth: 44,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: '#E0E0E0',
    borderRadius: 8,
    backgroundColor: '#F9F9F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  pickerContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  pickerOption: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: '#F5F5F5',
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  pickerOptionSelected: {
    backgroundColor: '#007AFF',
    borderColor: '#007AFF',
  },
  pickerOptionText: {
    fontSize: 14,
    color: '#000',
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
