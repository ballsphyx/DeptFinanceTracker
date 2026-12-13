import { Ionicons } from '@expo/vector-icons';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useMemo, useState, type ReactNode } from 'react';
import { FlatList, Modal, Pressable, StyleSheet, TextInput, View, type KeyboardTypeOptions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { todayIso } from '../core/common';
import { getCurrencySymbol } from '../core/money';
import { formatDate } from '../core/share';
import { Divider, IconButton, SearchBar, Text } from './components';
import { font, radius, space, useColors } from './theme';

function FieldShell({ label, hint, error, children }: { label?: string; hint?: string; error?: string; children: ReactNode }) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      {label ? <Text variant="small" style={{ fontWeight: '600', color: c.text }}>{label}</Text> : null}
      {children}
      {error ? <Text variant="caption" color={c.danger}>{error}</Text> : hint ? <Text variant="caption">{hint}</Text> : null}
    </View>
  );
}

export function TextField({
  label,
  value,
  onChangeText,
  placeholder,
  hint,
  error,
  multiline,
  keyboardType,
  autoCapitalize = 'sentences',
  autoFocus,
  prefix,
}: {
  label?: string;
  value: string;
  onChangeText: (s: string) => void;
  placeholder?: string;
  hint?: string;
  error?: string;
  multiline?: boolean;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  autoFocus?: boolean;
  prefix?: string;
}) {
  const c = useColors();
  const [focused, setFocused] = useState(false);
  return (
    <FieldShell label={label} hint={hint} error={error}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: multiline ? 'flex-start' : 'center',
          backgroundColor: c.surface,
          borderRadius: radius.sm,
          borderWidth: focused ? 2 : 1,
          borderColor: error ? c.danger : focused ? c.accent : c.border,
          paddingHorizontal: focused ? space.md - 1 : space.md,
          minHeight: multiline ? 88 : 48,
        }}
      >
        {prefix ? <Text variant="bodyStrong" color={c.textSecondary} style={{ marginRight: 4 }}>{prefix}</Text> : null}
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={c.muted}
          multiline={multiline}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          autoFocus={autoFocus}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={{ flex: 1, color: c.text, fontSize: font.bodyLg, paddingVertical: multiline ? space.md : 0, textAlignVertical: multiline ? 'top' : 'center' }}
        />
      </View>
    </FieldShell>
  );
}

export function MoneyField(props: { label?: string; value: string; onChangeText: (s: string) => void; hint?: string; error?: string; placeholder?: string; autoFocus?: boolean }) {
  return <TextField {...props} keyboardType="decimal-pad" prefix={getCurrencySymbol()} placeholder={props.placeholder ?? '0'} autoCapitalize="none" />;
}

/** Shows a date; tapping opens the Android date picker. Value is YYYY-MM-DD or ''. */
export function DateField({ label, value, onChange, hint, optional }: { label?: string; value: string; onChange: (iso: string) => void; hint?: string; optional?: boolean }) {
  const c = useColors();
  const open = () => {
    const current = value ? new Date(`${value}T12:00:00`) : new Date();
    DateTimePickerAndroid.open({
      value: current,
      mode: 'date',
      onChange: (e, d) => {
        if (e.type === 'set' && d) onChange(todayIso(d));
      },
    });
  };
  return (
    <FieldShell label={label} hint={hint}>
      <Pressable
        onPress={open}
        style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: c.surface, borderRadius: radius.sm, borderWidth: 1, borderColor: c.border, paddingHorizontal: space.md, minHeight: 48, gap: space.sm }}
      >
        <Ionicons name="calendar-outline" size={18} color={c.textSecondary} />
        <Text variant="body" color={value ? c.text : c.muted} style={{ flex: 1, fontSize: font.bodyLg }}>
          {value ? formatDate(value) : 'No date'}
        </Text>
        {optional && value ? <IconButton icon="close" label="Clear date" onPress={() => onChange('')} color={c.muted} /> : null}
      </Pressable>
    </FieldShell>
  );
}

export interface Option<T> {
  value: T;
  label: string;
  subtitle?: string;
  disabled?: boolean;
}

/** A field that opens a searchable list of options in a bottom sheet. */
export function SelectField<T extends string | number>({
  label,
  value,
  options,
  onChange,
  placeholder = 'Choose',
  hint,
  title,
  searchable,
}: {
  label?: string;
  value: T | null;
  options: Option<T>[];
  onChange: (v: T) => void;
  placeholder?: string;
  hint?: string;
  title?: string;
  searchable?: boolean;
}) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);
  return (
    <FieldShell label={label} hint={hint}>
      <Pressable
        onPress={() => setOpen(true)}
        style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: c.surface, borderRadius: radius.sm, borderWidth: 1, borderColor: c.border, paddingHorizontal: space.md, minHeight: 48, gap: space.sm }}
      >
        <View style={{ flex: 1, paddingVertical: space.sm }}>
          <Text variant="body" color={selected ? c.text : c.muted} style={{ fontSize: font.bodyLg }} numberOfLines={1}>
            {selected ? selected.label : placeholder}
          </Text>
          {selected?.subtitle ? <Text variant="caption" numberOfLines={1}>{selected.subtitle}</Text> : null}
        </View>
        <Ionicons name="chevron-down" size={18} color={c.muted} />
      </Pressable>
      <PickerSheet
        visible={open}
        title={title ?? label ?? placeholder}
        options={options}
        value={value}
        searchable={searchable ?? options.length > 8}
        onClose={() => setOpen(false)}
        onPick={(v) => {
          setOpen(false);
          onChange(v);
        }}
      />
    </FieldShell>
  );
}

export function PickerSheet<T extends string | number>({
  visible,
  title,
  options,
  value,
  searchable,
  onClose,
  onPick,
}: {
  visible: boolean;
  title: string;
  options: Option<T>[];
  value: T | null;
  searchable?: boolean;
  onClose: () => void;
  onPick: (v: T) => void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState('');
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? options.filter((o) => o.label.toLowerCase().includes(t) || o.subtitle?.toLowerCase().includes(t)) : options;
  }, [q, options]);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <Pressable style={{ flex: 1, backgroundColor: c.overlay }} onPress={onClose} />
      <View style={{ backgroundColor: c.bg, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, maxHeight: '80%', paddingBottom: insets.bottom + space.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', padding: space.lg, paddingBottom: space.sm }}>
          <Text variant="h3" style={{ flex: 1 }}>{title}</Text>
          <IconButton icon="close" label="Close" onPress={onClose} />
        </View>
        {searchable ? (
          <View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}>
            <SearchBar value={q} onChangeText={setQ} />
          </View>
        ) : null}
        <FlatList
          data={shown}
          keyExtractor={(o) => String(o.value)}
          keyboardShouldPersistTaps="handled"
          ItemSeparatorComponent={Divider}
          ListEmptyComponent={<Text variant="small" style={{ padding: space.lg }}>Nothing matches.</Text>}
          renderItem={({ item }) => (
            <Pressable
              disabled={item.disabled}
              onPress={() => onPick(item.value)}
              android_ripple={{ color: c.surfaceAlt }}
              style={{ paddingHorizontal: space.lg, paddingVertical: space.md, flexDirection: 'row', alignItems: 'center', gap: space.md, opacity: item.disabled ? 0.45 : 1 }}
            >
              <View style={{ flex: 1 }}>
                <Text variant="body">{item.label}</Text>
                {item.subtitle ? <Text variant="small">{item.subtitle}</Text> : null}
              </View>
              {item.value === value ? <Ionicons name="checkmark" size={20} color={c.accent} /> : null}
            </Pressable>
          )}
        />
      </View>
    </Modal>
  );
}

export function Toggle({ label, value, onChange, description }: { label: string; value: boolean; onChange: (v: boolean) => void; description?: string }) {
  const c = useColors();
  return (
    <Pressable onPress={() => onChange(!value)} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.xs }}>
      <View style={{ flex: 1 }}>
        <Text variant="body">{label}</Text>
        {description ? <Text variant="small">{description}</Text> : null}
      </View>
      <View style={{ width: 46, height: 28, borderRadius: 14, backgroundColor: value ? c.accent : c.border, padding: 3, alignItems: value ? 'flex-end' : 'flex-start' }}>
        <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff', borderWidth: StyleSheet.hairlineWidth, borderColor: c.border }} />
      </View>
    </Pressable>
  );
}

/** A two-option choice shown as large tappable cards. */
export function ChoiceCards<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string; description?: string; icon: React.ComponentProps<typeof Ionicons>['name'] }[]; onChange: (v: T) => void }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: space.sm }}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            style={{ flex: 1, padding: space.md, borderRadius: radius.md, borderWidth: active ? 2 : 1, borderColor: active ? c.accent : c.border, backgroundColor: active ? c.accentSoft : c.surface, gap: 4 }}
          >
            <Ionicons name={o.icon} size={20} color={active ? c.accent : c.textSecondary} />
            <Text variant="bodyStrong" color={active ? c.accent : c.text}>{o.label}</Text>
            {o.description ? <Text variant="caption">{o.description}</Text> : null}
          </Pressable>
        );
      })}
    </View>
  );
}
