import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { todayIso } from '@/core/common';
import { createExpense, getExpense, listFundSummaries, updateExpense } from '@/core/funds';
import { formatMoney, parseMoney } from '@/core/money';
import { discardPhotos } from '@/platform/files';
import { getDb, run, useQuery, useSemester } from '@/state/store';
import { Banner, Button, EmptyState, Footer, Screen, Text } from '@/ui/components';
import { DateField, MoneyField, SelectField, TextField } from '@/ui/fields';
import { Title } from '@/ui/layout';
import { PhotoStrip } from '@/ui/photos';
import { useColors } from '@/ui/theme';

const NO_LOAN = -1;

export default function ExpenseForm() {
  const params = useLocalSearchParams<{ id?: string; fundId?: string }>();
  const router = useRouter();
  const c = useColors();
  const { semester, readOnly } = useSemester();
  const [initial] = useState(() => (params.id ? getExpense(getDb(), Number(params.id)) : null));
  const [amount, setAmount] = useState('');
  const [fundId, setFundId] = useState<number | null>(initial?.fund_id ?? (params.fundId ? Number(params.fundId) : null));
  const [description, setDescription] = useState(initial?.description ?? '');
  const [payee, setPayee] = useState(initial?.payee ?? '');
  const [date, setDate] = useState(initial?.spent_at ?? todayIso());
  const [photos, setPhotos] = useState<string[]>([]);
  const [borrowFrom, setBorrowFrom] = useState<number | null>(null);
  const [tried, setTried] = useState(false);
  const saved = useRef(false);
  const photosRef = useRef<string[]>([]);
  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);
  useEffect(() => () => {
    if (!saved.current) discardPhotos(photosRef.current);
  }, []);

  const funds = useQuery((db) => (semester ? listFundSummaries(db, semester.id) : []), [semester?.id]);
  if (!semester) return <EmptyState icon="school-outline" title="No semester yet" />;
  if (readOnly) return <Screen><Title title="Expense" /><Banner tone="neutral">This semester is read-only.</Banner></Screen>;

  const fund = funds.find((f) => f.id === fundId);
  const cents = parseMoney(amount);
  const shortfall = !initial && fund && cents ? cents - Math.max(fund.balance_cents, 0) : 0;
  const lenders = funds.filter((f) => f.id !== fundId && f.balance_cents >= shortfall);

  const save = () => {
    setTried(true);
    if (initial) {
      const ok = run((db) => {
        updateExpense(db, initial.id, { spentAt: date, description, payee });
        return true;
      });
      if (ok) router.back();
      return;
    }
    if (!cents || !fundId) return;
    if (shortfall > 0 && borrowFrom === null) return;
    const id = run((db) =>
      createExpense(db, semester.id, {
        fundId,
        spentAt: date,
        amountCents: cents,
        description,
        payee,
        photos,
        borrowFromFundId: borrowFrom && borrowFrom !== NO_LOAN ? borrowFrom : null,
      }),
    );
    if (id) {
      saved.current = true;
      router.replace({ pathname: '/expense/[id]', params: { id } });
    }
  };

  return (
    <Screen footer={<Footer><Button label={initial ? 'Save changes' : 'Save expense'} variant="primary" onPress={save} /></Footer>}>
      <Title title={initial ? 'Edit expense' : 'Add expense'} />
      {initial ? (
        <Banner tone="neutral">
          {formatMoney(initial.amount_cents)} from {initial.fund_name}. To change the amount or fund, void this expense and add it again.
        </Banner>
      ) : (
        <>
          <MoneyField label="Amount" value={amount} onChangeText={setAmount} error={tried && !cents ? 'Enter an amount more than zero.' : undefined} autoFocus />
          <SelectField
            label="Paid from fund"
            value={fundId}
            onChange={(v) => {
              setFundId(v);
              setBorrowFrom(null);
            }}
            options={funds.map((f) => ({ value: f.id, label: f.name, subtitle: `Balance ${formatMoney(f.balance_cents)}` }))}
            hint={tried && !fundId ? 'Pick a fund.' : undefined}
          />
          {shortfall > 0 && fund ? (
            <View style={{ gap: 8 }}>
              <Banner tone="warning" icon="alert-circle-outline">
                {fund.name} only has {formatMoney(Math.max(fund.balance_cents, 0))}. You can borrow the {formatMoney(shortfall)} shortfall from another fund; it'll stay owed until repaid.
              </Banner>
              <SelectField
                label="Borrow the shortfall from"
                value={borrowFrom}
                onChange={setBorrowFrom}
                options={[
                  ...lenders.map((f) => ({ value: f.id, label: f.name, subtitle: `Balance ${formatMoney(f.balance_cents)}` })),
                  { value: NO_LOAN, label: "Don't borrow", subtitle: `${fund.name} will go negative` },
                ]}
              />
              {tried && borrowFrom === null ? <Text variant="caption" color={c.danger}>Choose a fund to borrow from, or "Don't borrow".</Text> : null}
            </View>
          ) : null}
        </>
      )}
      <TextField label="What was it for?" value={description} onChangeText={setDescription} placeholder="Tarpaulin printing" error={tried && !description.trim() ? 'Enter a description.' : undefined} />
      <TextField label="Paid to (optional)" value={payee} onChangeText={setPayee} placeholder="Print shop" autoCapitalize="words" />
      <DateField label="Date" value={date} onChange={setDate} />
      {!initial ? (
        <View style={{ gap: 6 }}>
          <Text variant="small" style={{ fontWeight: '600', color: c.text }}>Receipt photos</Text>
          <PhotoStrip files={photos} onAdd={(n) => setPhotos((p) => [...p, ...n])} />
        </View>
      ) : null}
    </Screen>
  );
}
