import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps, ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text as RNText,
  TextInput,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { formatMoney } from '../core/money';
import type { PayStatus } from '../core/types';
import { font, radius, space, useColors } from './theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];

// ---------- text ----------

type TextVariant = 'h1' | 'h2' | 'h3' | 'body' | 'bodyStrong' | 'small' | 'caption' | 'label';

export function Text({
  children,
  variant = 'body',
  color,
  style,
  numberOfLines,
  selectable,
}: {
  children: ReactNode;
  variant?: TextVariant;
  color?: string;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
  selectable?: boolean;
}) {
  const c = useColors();
  const styles: Record<TextVariant, TextStyle> = {
    h1: { fontSize: font.h1, fontWeight: '700', color: c.text, letterSpacing: -0.4 },
    h2: { fontSize: font.h2, fontWeight: '700', color: c.text, letterSpacing: -0.2 },
    h3: { fontSize: font.h3, fontWeight: '600', color: c.text },
    body: { fontSize: font.body, color: c.text, lineHeight: 21 },
    bodyStrong: { fontSize: font.body, color: c.text, fontWeight: '600', lineHeight: 21 },
    small: { fontSize: font.small, color: c.textSecondary, lineHeight: 18 },
    caption: { fontSize: font.caption, color: c.muted, lineHeight: 16 },
    label: { fontSize: font.caption, color: c.textSecondary, fontWeight: '600', letterSpacing: 0.4, textTransform: 'uppercase' },
  };
  const base = styles[variant];
  return (
    <RNText style={[base, color ? { color } : null, style]} numberOfLines={numberOfLines} selectable={selectable}>
      {children}
    </RNText>
  );
}

export function Money({ cents, style, variant = 'bodyStrong', signed, colorize }: { cents: number; style?: StyleProp<TextStyle>; variant?: TextVariant; signed?: boolean; colorize?: boolean }) {
  const c = useColors();
  return (
    <Text variant={variant} style={[{ fontVariant: ['tabular-nums'] }, colorize && cents < 0 ? { color: c.danger } : null, style]}>
      {formatMoney(cents, { sign: signed })}
    </Text>
  );
}

// ---------- layout ----------

export function Screen({ children, scroll = true, padded = true, footer }: { children: ReactNode; scroll?: boolean; padded?: boolean; footer?: ReactNode }) {
  const c = useColors();
  const inner = padded ? { padding: space.lg, paddingBottom: space.xxl + space.lg, gap: space.lg } : undefined;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {scroll ? (
        <ScrollView contentContainerStyle={inner} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, inner]}>{children}</View>
      )}
      {footer}
    </View>
  );
}

/** Sticky bottom bar for primary actions. */
export function Footer({ children }: { children: ReactNode }) {
  const c = useColors();
  return (
    <View
      style={{
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: c.border,
        backgroundColor: c.surface,
        padding: space.md,
        paddingHorizontal: space.lg,
        gap: space.sm,
      }}
    >
      {children}
    </View>
  );
}

export function Card({ children, style, onPress }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  const c = useColors();
  const s: ViewStyle = { backgroundColor: c.surface, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border, overflow: 'hidden' };
  if (onPress) {
    return (
      <Pressable onPress={onPress} android_ripple={{ color: c.surfaceAlt }} style={[s, style]}>
        {children}
      </Pressable>
    );
  }
  return <View style={[s, style]}>{children}</View>;
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: -space.xs }}>
      <Text variant="label">{children}</Text>
      {action}
    </View>
  );
}

export function Row({ children, style, gap = space.sm }: { children: ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

export function Divider() {
  const c = useColors();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.border, marginLeft: space.lg }} />;
}

/** A tappable list row with title, subtitle and right-side content. */
export function ListItem({
  title,
  subtitle,
  right,
  left,
  onPress,
  onLongPress,
  chevron,
  muted,
  danger,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  right?: ReactNode;
  left?: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  chevron?: boolean;
  muted?: boolean;
  danger?: boolean;
}) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={!onPress && !onLongPress}
      android_ripple={{ color: c.surfaceAlt }}
      style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: space.md, paddingHorizontal: space.lg, minHeight: 56, gap: space.md }}
    >
      {left}
      <View style={{ flex: 1, gap: 2 }}>
        {typeof title === 'string' ? (
          <Text variant="body" numberOfLines={2} color={danger ? c.danger : muted ? c.muted : undefined} style={muted ? { textDecorationLine: 'line-through' } : undefined}>
            {title}
          </Text>
        ) : (
          title
        )}
        {subtitle ? typeof subtitle === 'string' ? <Text variant="small" numberOfLines={2}>{subtitle}</Text> : subtitle : null}
      </View>
      {right}
      {chevron ? <Ionicons name="chevron-forward" size={18} color={c.muted} /> : null}
    </Pressable>
  );
}

/** Renders items inside one card with dividers. */
export function List<T>({ items, render, empty, keyOf }: { items: T[]; render: (item: T, i: number) => ReactNode; empty?: ReactNode; keyOf?: (item: T, i: number) => string | number }) {
  if (!items.length) return empty ? <>{empty}</> : null;
  return (
    <Card>
      {items.map((it, i) => (
        <View key={keyOf ? keyOf(it, i) : i}>
          {i > 0 ? <Divider /> : null}
          {render(it, i)}
        </View>
      ))}
    </Card>
  );
}

// ---------- buttons ----------

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({
  label,
  onPress,
  variant = 'secondary',
  icon,
  disabled,
  loading,
  style,
  compact,
}: {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
}) {
  const c = useColors();
  const palette = {
    primary: { bg: c.accent, fg: c.onAccent, border: c.accent },
    secondary: { bg: c.surface, fg: c.text, border: c.border },
    ghost: { bg: 'transparent', fg: c.accent, border: 'transparent' },
    danger: { bg: c.surface, fg: c.danger, border: c.border },
  }[variant];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      android_ripple={{ color: variant === 'primary' ? 'rgba(255,255,255,0.2)' : c.surfaceAlt }}
      style={({ pressed }) => [
        {
          minHeight: compact ? 38 : 48,
          paddingHorizontal: compact ? space.md : space.lg,
          borderRadius: radius.sm,
          backgroundColor: palette.bg,
          borderWidth: variant === 'secondary' || variant === 'danger' ? 1 : 0,
          borderColor: palette.border,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: space.sm,
          opacity: disabled ? 0.45 : pressed ? 0.85 : 1,
          overflow: 'hidden',
        },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={palette.fg} size="small" /> : icon ? <Ionicons name={icon} size={compact ? 16 : 18} color={palette.fg} /> : null}
      <Text variant="bodyStrong" color={palette.fg} style={compact ? { fontSize: font.small } : undefined}>
        {label}
      </Text>
    </Pressable>
  );
}

export function IconButton({ icon, onPress, label, color }: { icon: IconName; onPress: () => void; label: string; color?: string }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityLabel={label} hitSlop={8} style={{ padding: space.sm }} android_ripple={{ color: c.surfaceAlt, borderless: true }}>
      <Ionicons name={icon} size={22} color={color ?? c.text} />
    </Pressable>
  );
}

// ---------- status ----------

export function Pill({ label, tone = 'neutral', icon }: { label: string; tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'accent'; icon?: IconName }) {
  const c = useColors();
  const t = {
    neutral: { bg: c.surfaceAlt, fg: c.textSecondary },
    success: { bg: c.successSoft, fg: c.success },
    warning: { bg: c.warningSoft, fg: c.warning },
    danger: { bg: c.dangerSoft, fg: c.danger },
    accent: { bg: c.accentSoft, fg: c.accent },
  }[tone];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: t.bg, borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 3 }}>
      {icon ? <Ionicons name={icon} size={12} color={t.fg} /> : null}
      <Text variant="caption" color={t.fg} style={{ fontWeight: '600' }}>
        {label}
      </Text>
    </View>
  );
}

export function StatusPill({ status }: { status: PayStatus }) {
  if (status === 'paid') return <Pill label="Paid" tone="success" icon="checkmark" />;
  if (status === 'exempt') return <Pill label="Exempt" tone="neutral" />;
  return <Pill label="Unpaid" tone="warning" />;
}

export function Stat({ label, value, tone, style }: { label: string; value: string; tone?: 'danger' | 'accent'; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return (
    <View style={[{ flex: 1, backgroundColor: c.surface, borderRadius: radius.md, padding: space.md, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border, gap: 2 }, style]}>
      <Text variant="small" numberOfLines={1}>
        {label}
      </Text>
      <Text variant="h2" color={tone === 'danger' ? c.danger : tone === 'accent' ? c.accent : undefined} style={{ fontVariant: ['tabular-nums'], fontSize: font.stat }} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

export function ProgressBar({ value, total, height = 6 }: { value: number; total: number; height?: number }) {
  const c = useColors();
  const pct = total > 0 ? Math.min(1, value / total) : 0;
  return (
    <View style={{ height, borderRadius: height, backgroundColor: c.surfaceAlt, overflow: 'hidden' }}>
      <View style={{ width: `${pct * 100}%`, height: '100%', backgroundColor: pct >= 1 ? c.success : c.accent, borderRadius: height }} />
    </View>
  );
}

export function Banner({ children, tone = 'warning', icon, onPress, action }: { children: ReactNode; tone?: 'warning' | 'accent' | 'danger' | 'neutral'; icon?: IconName; onPress?: () => void; action?: string }) {
  const c = useColors();
  const t = {
    warning: { bg: c.warningSoft, fg: c.warning },
    accent: { bg: c.accentSoft, fg: c.accent },
    danger: { bg: c.dangerSoft, fg: c.danger },
    neutral: { bg: c.surfaceAlt, fg: c.textSecondary },
  }[tone];
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={{ backgroundColor: t.bg, borderRadius: radius.sm, padding: space.md, flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
      {icon ? <Ionicons name={icon} size={18} color={t.fg} /> : null}
      <Text variant="small" color={t.fg} style={{ flex: 1 }}>
        {children}
      </Text>
      {action ? (
        <Text variant="small" color={t.fg} style={{ fontWeight: '700' }}>
          {action}
        </Text>
      ) : null}
    </Pressable>
  );
}

export function EmptyState({ icon, title, body, action }: { icon: IconName; title: string; body?: string; action?: ReactNode }) {
  const c = useColors();
  return (
    <View style={{ alignItems: 'center', paddingVertical: space.xxl, paddingHorizontal: space.lg, gap: space.sm }}>
      <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: c.accentSoft, alignItems: 'center', justifyContent: 'center', marginBottom: space.xs }}>
        <Ionicons name={icon} size={26} color={c.accent} />
      </View>
      <Text variant="h3" style={{ textAlign: 'center' }}>
        {title}
      </Text>
      {body ? (
        <Text variant="small" style={{ textAlign: 'center', maxWidth: 300 }}>
          {body}
        </Text>
      ) : null}
      {action ? <View style={{ marginTop: space.sm, alignSelf: 'stretch' }}>{action}</View> : null}
    </View>
  );
}

export function SearchBar({ value, onChangeText, placeholder = 'Search' }: { value: string; onChangeText: (s: string) => void; placeholder?: string }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: c.surface, borderRadius: radius.sm, borderWidth: 1, borderColor: c.border, paddingHorizontal: space.md, gap: space.sm, height: 44 }}>
      <Ionicons name="search" size={18} color={c.muted} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={c.muted}
        style={{ flex: 1, color: c.text, fontSize: font.body, paddingVertical: 0 }}
        autoCorrect={false}
        returnKeyType="search"
      />
      {value ? <IconButton icon="close-circle" label="Clear search" onPress={() => onChangeText('')} color={c.muted} /> : null}
    </View>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: c.surfaceAlt, borderRadius: radius.sm, padding: 3 }}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            style={{ flex: 1, paddingVertical: 8, borderRadius: radius.sm - 2, alignItems: 'center', backgroundColor: active ? c.surface : 'transparent' }}
          >
            <Text variant="small" color={active ? c.text : c.textSecondary} style={{ fontWeight: active ? '700' : '500' }} numberOfLines={1}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Horizontal scrolling filter chips. */
export function Chips<T extends string | number>({ value, options, onChange }: { value: T | null; options: { value: T; label: string }[]; onChange: (v: T | null) => void }) {
  const c = useColors();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            onPress={() => onChange(active ? null : o.value)}
            style={{
              paddingHorizontal: space.md,
              height: 34,
              justifyContent: 'center',
              borderRadius: radius.pill,
              borderWidth: 1,
              borderColor: active ? c.accent : c.border,
              backgroundColor: active ? c.accentSoft : c.surface,
            }}
          >
            <Text variant="small" color={active ? c.accent : c.textSecondary} style={{ fontWeight: '600' }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function KeyValue({ label, value, valueColor }: { label: string; value: ReactNode; valueColor?: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: space.sm, paddingHorizontal: space.lg, gap: space.md }}>
      <Text variant="small">{label}</Text>
      {typeof value === 'string' ? (
        <Text variant="bodyStrong" color={valueColor} style={{ fontVariant: ['tabular-nums'], flexShrink: 1, textAlign: 'right' }}>
          {value}
        </Text>
      ) : (
        value
      )}
    </View>
  );
}

export function Checkbox({ checked, disabled }: { checked: boolean; disabled?: boolean }) {
  const c = useColors();
  return (
    <View
      style={{
        width: 24,
        height: 24,
        borderRadius: 6,
        borderWidth: 2,
        borderColor: disabled ? c.border : checked ? c.accent : c.muted,
        backgroundColor: checked ? c.accent : disabled ? c.surfaceAlt : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {checked ? <Ionicons name="checkmark" size={16} color={c.onAccent} /> : null}
    </View>
  );
}
