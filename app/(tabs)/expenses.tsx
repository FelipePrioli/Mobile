import { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, TextInput, Modal, Alert, ActivityIndicator } from 'react-native';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/lib/supabase';
import { useRealtimeSync } from '@/hooks/useRealtimeSync';
import { Receipt, Plus, Eye, X, Calendar, ChevronUp, ChevronDown } from 'lucide-react-native';
import DateInput from '@/components/DateInput';

type Expense = {
  id: string;
  vehicle_id: string;
  category: string;
  amount: number;
  date: string;
  description?: string;
  mileage?: number;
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
  const cents = parseInt(digits, 10);
  const value = cents / 100;
  return value.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function parseCurrency(formatted: string): number {
  if (!formatted) return NaN;
  const normalized = formatted.replace(/\./g, '').replace(',', '.');
  return parseFloat(normalized);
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

const EXPENSE_CATEGORIES = [
  { value: 'fuel', label: 'Combustível' },
  { value: 'maintenance', label: 'Manutenção' },
  { value: 'insurance', label: 'Seguro' },
  { value: 'toll', label: 'Pedágio' },
  { value: 'parking', label: 'Estacionamento' },
  { value: 'wash', label: 'Lavagem' },
  { value: 'other', label: 'Outros' },
];

export default function Expenses() {
  const { user } = useAuth();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalVisible, setModalVisible] = useState(false);
  const [viewingExpense, setViewingExpense] = useState<Expense | null>(null);
  const [viewModalVisible, setViewModalVisible] = useState(false);
  const [formData, setFormData] = useState({
    vehicle_id: '',
    category: 'fuel',
    amount: '',
    date: new Date().toISOString().split('T')[0],
    description: '',
    mileage: '',
  });

  useEffect(() => {
    loadData();
  }, []);

  const reload = useCallback(() => {
    loadData();
  }, [user?.id]);

  useRealtimeSync(['expenses', 'vehicles'], user?.id, reload);

  const loadData = async () => {
    if (!user) return;

    try {
      const [expensesResult, vehiclesResult] = await Promise.all([
        supabase
          .from('expenses')
          .select('*')
          .eq('user_id', user.id)
          .order('date', { ascending: false }),
        supabase
          .from('vehicles')
          .select('id, make, model, current_mileage')
          .eq('user_id', user.id),
      ]);

      if (expensesResult.error) throw expensesResult.error;
      if (vehiclesResult.error) throw vehiclesResult.error;

      setExpenses(expensesResult.data || []);
      setVehicles(vehiclesResult.data || []);
    } catch (error) {
      console.error('Error loading data:', error);
      Alert.alert('Erro', 'Não foi possível carregar as despesas');
    } finally {
      setLoading(false);
    }
  };

  const openAddModal = () => {
    const firstVehicle = vehicles[0];
    setFormData({
      vehicle_id: firstVehicle ? firstVehicle.id : '',
      category: 'fuel',
      amount: '',
      date: new Date().toISOString().split('T')[0],
      description: '',
      mileage: firstVehicle ? formatMileage(firstVehicle.current_mileage.toString()) : '',
    });
    setModalVisible(true);
  };

  const openViewModal = (expense: Expense) => {
    setViewingExpense(expense);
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

  const selectVehicle = (vehicleId: string) => {
    const v = vehicles.find((x) => x.id === vehicleId);
    setFormData((prev) => ({
      ...prev,
      vehicle_id: vehicleId,
      mileage: v ? formatMileage(v.current_mileage.toString()) : prev.mileage,
    }));
  };

  const handleSave = async () => {
    if (!user || !formData.vehicle_id || !formData.amount) {
      Alert.alert('Erro', 'Por favor, preencha os campos obrigatórios');
      return;
    }

    const amount = parseCurrency(formData.amount);
    const mileage = formData.mileage ? parseMileage(formData.mileage) : null;

    if (isNaN(amount) || amount < 0) {
      Alert.alert('Erro', 'Valor deve ser um número positivo');
      return;
    }

    if (mileage !== null && (isNaN(mileage) || mileage < 0)) {
      Alert.alert('Erro', 'Quilometragem deve ser um número positivo');
      return;
    }

    const minMileage = getMinMileage();
    if (mileage !== null && mileage < minMileage) {
      Alert.alert('Erro', `Quilometragem não pode ser menor que ${minMileage.toLocaleString('pt-BR')} km (KM atual do veículo)`);
      return;
    }

    const expenseData = {
      user_id: user.id,
      vehicle_id: formData.vehicle_id,
      category: formData.category,
      amount,
      date: formData.date,
      description: formData.description || null,
      mileage,
    };

    try {
      const { error } = await supabase
        .from('expenses')
        .insert([expenseData]);

      if (error) throw error;

      if (mileage !== null) {
        const vehicle = vehicles.find((v) => v.id === formData.vehicle_id);
        if (vehicle && mileage > vehicle.current_mileage) {
          const { error: vehicleError } = await supabase
            .from('vehicles')
            .update({ current_mileage: mileage })
            .eq('id', vehicle.id);

          if (vehicleError) throw vehicleError;
        }
      }

      Alert.alert('Sucesso', 'Despesa adicionada com sucesso');

      setModalVisible(false);
      loadData();
    } catch (error) {
      console.error('Error saving expense:', error);
      Alert.alert('Erro', 'Não foi possível salvar a despesa');
    }
  };

  const getVehicleName = (vehicleId: string) => {
    const vehicle = vehicles.find(v => v.id === vehicleId);
    return vehicle ? `${vehicle.make} ${vehicle.model}` : 'Veículo não encontrado';
  };

  const getCategoryLabel = (category: string) => {
    const cat = EXPENSE_CATEGORIES.find(c => c.value === category);
    return cat ? cat.label : category;
  };

  const getTotalExpenses = () => {
    return expenses.reduce((sum, expense) => sum + Number(expense.amount), 0);
  };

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
        <Receipt size={64} color="#C7C7CC" />
        <Text style={styles.emptyTitle}>Adicione um veículo primeiro</Text>
        <Text style={styles.emptySubtitle}>Você precisa cadastrar um veículo antes de adicionar despesas</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.totalLabel}>Total Gasto</Text>
        <Text style={styles.totalAmount}>R$ {getTotalExpenses().toFixed(2)}</Text>
      </View>

      <ScrollView style={styles.scrollView}>
        {expenses.length === 0 ? (
          <View style={styles.emptyState}>
            <Receipt size={64} color="#C7C7CC" />
            <Text style={styles.emptyTitle}>Nenhuma despesa registrada</Text>
            <Text style={styles.emptySubtitle}>Adicione sua primeira despesa para começar</Text>
          </View>
        ) : (
          expenses.map((expense) => (
            <View key={expense.id} style={styles.expenseCard}>
              <View style={styles.expenseIcon}>
                <Receipt size={24} color="#007AFF" />
              </View>
              <View style={styles.expenseInfo}>
                <Text style={styles.expenseCategory}>{getCategoryLabel(expense.category)}</Text>
                <Text style={styles.expenseVehicle}>{getVehicleName(expense.vehicle_id)}</Text>
                <View style={styles.expenseDetails}>
                  <View style={styles.expenseDate}>
                    <Calendar size={14} color="#666" />
                    <Text style={styles.expenseDateText}>
                      {new Date(expense.date).toLocaleDateString('pt-BR')}
                    </Text>
                  </View>
                  {expense.mileage && (
                    <Text style={styles.expenseMileage}>{expense.mileage.toLocaleString()} km</Text>
                  )}
                </View>
                {expense.description && (
                  <Text style={styles.expenseDescription}>{expense.description}</Text>
                )}
              </View>
              <View style={styles.expenseRight}>
                <Text style={styles.expenseAmount}>R$ {Number(expense.amount).toFixed(2)}</Text>
                <View style={styles.expenseActions}>
                  <TouchableOpacity
                    style={styles.actionButton}
                    onPress={() => openViewModal(expense)}
                  >
                    <Eye size={16} color="#007AFF" />
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          ))
        )}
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
              <Text style={styles.modalTitle}>Adicionar Despesa</Text>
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

              <Text style={styles.inputLabel}>Categoria *</Text>
              <View style={styles.pickerContainer}>
                {EXPENSE_CATEGORIES.map((cat) => (
                  <TouchableOpacity
                    key={cat.value}
                    style={[
                      styles.pickerOption,
                      formData.category === cat.value && styles.pickerOptionSelected
                    ]}
                    onPress={() => setFormData({ ...formData, category: cat.value })}
                  >
                    <Text style={[
                      styles.pickerOptionText,
                      formData.category === cat.value && styles.pickerOptionTextSelected
                    ]}>
                      {cat.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.inputLabel}>Valor (R$) *</Text>
              <TextInput
                style={styles.input}
                value={formData.amount}
                onChangeText={(text) => setFormData({ ...formData, amount: formatCurrencyInput(text) })}
                placeholder="0,00"
                keyboardType="decimal-pad"
              />

              <Text style={styles.inputLabel}>Data *</Text>
              <DateInput
                value={formData.date}
                onChange={(text) => setFormData({ ...formData, date: text })}
              />

              <Text style={styles.inputLabel}>Quilometragem</Text>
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
                  <TouchableOpacity
                    style={styles.stepperBtn}
                    onPress={() => adjustMileage(100)}
                    activeOpacity={0.7}
                  >
                    <ChevronUp size={18} color="#007AFF" />
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.stepperBtn}
                    onPress={() => adjustMileage(-100)}
                    activeOpacity={0.7}
                  >
                    <ChevronDown size={18} color="#007AFF" />
                  </TouchableOpacity>
                </View>
              </View>

              <Text style={styles.inputLabel}>Descrição</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                value={formData.description}
                onChangeText={(text) => setFormData({ ...formData, description: text })}
                placeholder="Detalhes adicionais (opcional)"
                multiline
                numberOfLines={3}
              />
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
              <Text style={styles.modalTitle}>Detalhes da Despesa</Text>
              <TouchableOpacity onPress={() => setViewModalVisible(false)}>
                <X size={24} color="#000" />
              </TouchableOpacity>
            </View>

            {viewingExpense && (
              <ScrollView style={styles.modalForm}>
                <Text style={styles.detailLabel}>Veículo</Text>
                <Text style={styles.detailValue}>{getVehicleName(viewingExpense.vehicle_id)}</Text>

                <Text style={styles.detailLabel}>Categoria</Text>
                <Text style={styles.detailValue}>{getCategoryLabel(viewingExpense.category)}</Text>

                <Text style={styles.detailLabel}>Valor</Text>
                <Text style={styles.detailValue}>
                  R$ {Number(viewingExpense.amount).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </Text>

                <Text style={styles.detailLabel}>Data</Text>
                <Text style={styles.detailValue}>
                  {new Date(viewingExpense.date).toLocaleDateString('pt-BR')}
                </Text>

                <Text style={styles.detailLabel}>Quilometragem</Text>
                <Text style={styles.detailValue}>
                  {viewingExpense.mileage ? `${viewingExpense.mileage.toLocaleString('pt-BR')} km` : '-'}
                </Text>

                <Text style={styles.detailLabel}>Descrição</Text>
                <Text style={styles.detailValue}>{viewingExpense.description || '-'}</Text>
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
  header: {
    backgroundColor: '#007AFF',
    padding: 20,
    alignItems: 'center',
  },
  totalLabel: {
    fontSize: 16,
    color: '#fff',
    opacity: 0.9,
  },
  totalAmount: {
    fontSize: 32,
    fontWeight: 'bold',
    color: '#fff',
    marginTop: 4,
  },
  scrollView: {
    flex: 1,
    padding: 16,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 100,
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
    paddingHorizontal: 40,
  },
  expenseCard: {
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
  expenseIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#E3F2FD',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  expenseInfo: {
    flex: 1,
  },
  expenseCategory: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#000',
    marginBottom: 4,
  },
  expenseVehicle: {
    fontSize: 14,
    color: '#666',
    marginBottom: 4,
  },
  expenseDetails: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 4,
  },
  expenseDate: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  expenseDateText: {
    fontSize: 12,
    color: '#666',
  },
  expenseMileage: {
    fontSize: 12,
    color: '#666',
  },
  expenseDescription: {
    fontSize: 12,
    color: '#999',
    marginTop: 4,
  },
  expenseRight: {
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  expenseAmount: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#34C759',
  },
  expenseActions: {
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
