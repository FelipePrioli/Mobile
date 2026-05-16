import { useState } from 'react';
import { Modal, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react-native';

type DateInputProps = {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
};

export function isoToBr(iso: string): string {
  if (!iso) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) return iso;
  const [, y, m, d] = match;
  return `${d}/${m}/${y}`;
}

export function brToIso(br: string): string {
  if (!br) return '';
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(br.trim());
  if (!match) return '';
  const [, d, m, y] = match;
  return `${y}-${m}-${d}`;
}

function maskBrDate(input: string): string {
  const digits = input.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

const MONTHS_PT = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];
const WEEKDAYS_PT = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

function parseIsoDate(iso: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (match) {
    const [, y, m, d] = match;
    return new Date(Number(y), Number(m) - 1, Number(d));
  }
  return new Date();
}

function formatIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export default function DateInput({ value, onChange, placeholder }: DateInputProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [viewDate, setViewDate] = useState<Date>(() =>
    /^\d{4}-\d{2}-\d{2}$/.test(value) ? parseIsoDate(value) : new Date()
  );

  const openPicker = () => {
    setViewDate(/^\d{4}-\d{2}-\d{2}$/.test(value) ? parseIsoDate(value) : new Date());
    setPickerOpen(true);
  };

  const handleTextChange = (text: string) => {
    const masked = maskBrDate(text);
    const iso = brToIso(masked);
    if (iso) {
      onChange(iso);
    } else {
      onChange(masked);
    }
  };

  const display = /^\d{4}-\d{2}-\d{2}/.test(value) ? isoToBr(value) : value;

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const firstDayOfMonth = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const selectedIso = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '';

  const cells: (number | null)[] = [];
  for (let i = 0; i < firstDayOfMonth; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);

  const goPrev = () => setViewDate(new Date(year, month - 1, 1));
  const goNext = () => setViewDate(new Date(year, month + 1, 1));
  const pickDay = (d: number) => {
    const iso = formatIso(new Date(year, month, d));
    onChange(iso);
    setPickerOpen(false);
  };

  return (
    <View style={styles.wrapper}>
      <TextInput
        style={styles.input}
        value={display}
        onChangeText={handleTextChange}
        placeholder={placeholder || 'DD/MM/AAAA'}
        keyboardType={Platform.OS === 'web' ? 'default' : 'numeric'}
        maxLength={10}
      />
      <TouchableOpacity style={styles.iconBtn} onPress={openPicker} activeOpacity={0.7}>
        <Calendar size={20} color="#007AFF" />
      </TouchableOpacity>

      <Modal
        visible={pickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setPickerOpen(false)}
      >
        <TouchableOpacity
          style={styles.pickerOverlay}
          activeOpacity={1}
          onPress={() => setPickerOpen(false)}
        >
          <TouchableOpacity activeOpacity={1} style={styles.pickerCard}>
            <View style={styles.pickerHeader}>
              <TouchableOpacity onPress={goPrev} style={styles.navBtn}>
                <ChevronLeft size={22} color="#007AFF" />
              </TouchableOpacity>
              <Text style={styles.pickerTitle}>
                {MONTHS_PT[month]} {year}
              </Text>
              <TouchableOpacity onPress={goNext} style={styles.navBtn}>
                <ChevronRight size={22} color="#007AFF" />
              </TouchableOpacity>
            </View>

            <View style={styles.weekRow}>
              {WEEKDAYS_PT.map((w, i) => (
                <Text key={i} style={styles.weekDay}>{w}</Text>
              ))}
            </View>

            <View style={styles.grid}>
              {cells.map((d, i) => {
                if (d === null) {
                  return <View key={i} style={styles.cell} />;
                }
                const cellIso = formatIso(new Date(year, month, d));
                const isSelected = cellIso === selectedIso;
                return (
                  <TouchableOpacity
                    key={i}
                    style={[styles.cell, styles.dayCell, isSelected && styles.dayCellSelected]}
                    onPress={() => pickDay(d)}
                  >
                    <Text style={[styles.dayText, isSelected && styles.dayTextSelected]}>
                      {d}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity
              style={styles.closeBtn}
              onPress={() => setPickerOpen(false)}
            >
              <Text style={styles.closeBtnText}>Fechar</Text>
            </TouchableOpacity>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E0E0E0',
    borderRadius: 8,
    backgroundColor: '#F9F9F9',
  },
  input: {
    flex: 1,
    padding: 12,
    fontSize: 16,
    color: '#000',
  },
  iconBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  pickerOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  pickerCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 12,
    elevation: 8,
  },
  pickerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  pickerTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#000',
    textTransform: 'capitalize',
  },
  navBtn: {
    padding: 6,
    borderRadius: 8,
  },
  weekRow: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  weekDay: {
    flex: 1,
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '600',
    color: '#666',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  cell: {
    width: `${100 / 7}%`,
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCell: {
    borderRadius: 999,
  },
  dayCellSelected: {
    backgroundColor: '#007AFF',
  },
  dayText: {
    fontSize: 14,
    color: '#000',
  },
  dayTextSelected: {
    color: '#fff',
    fontWeight: '700',
  },
  closeBtn: {
    marginTop: 12,
    alignSelf: 'flex-end',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  closeBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#007AFF',
  },
});
