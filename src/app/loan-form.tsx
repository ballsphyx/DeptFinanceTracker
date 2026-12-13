import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { todayIso } from '@/core/common';
import { createLoan, listFundSummaries } from '@/core/funds';
import { formatMoney, parseMoney } from '@/core/money';
import { run, useQuery, useSemester } from '@/state/store';
import { Banner, Button, EmptyState, Footer, Screen } from '@/ui/components';
import { DateField, MoneyField, SelectField, TextField } from '@/ui/fields';
import { Title } from '@/ui/layout';

export default function LoanForm() {
  const params = useLocalSearchParams<{ fromFundId?: string; toFundId?: string }>();
  const router = useRouter();
  const { semester, readOnly } = useSemester();
  const [from, setFrom] = useState<number | null>(params.fromFundId ? Number(params.fromFundId) : null);
  const [to, setTo] = useState<number | null>(params.toFundId ? Number(params.toFundId) : null);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [date, setDate] = useState(todayIso());
  const funds = useQuery((db) => (semester ? listFundSummaries(db, semester.id) : []), [semester?.id]);
  if (!semester) return <EmptyState icon="school-outline" title="No semester yet" />;
  if (readOnly) return <Screen><Title title="Lend between funds" /><Banner tone="neutral">This semester is read-only.</Banner></Screen>;
  const cents = parseMoney(amount);
  const fromFund = funds.find((f) => f.id === from);

  const save = () => {
    if (!from || !to || !cents) return;
    const id = run((db) => createLoan(db, semester.id, { fromFundId: from, toFundId: to, amountCents: cents, lentAt: date, reason }));
    if (id) router.replace({ pathname: '/loan/[id]', params: { id } });
  };

  const options = funds.map((f) => ({ value: f.id, label: f.name, subtitle: `Balance ${formatMoney(f.balance_cents)}` }));
  return (
    <Screen footer={<Footer><Button label="Record loan" variant="primary" onPress={save} disabled={!from || !to || !cents || from === to} /></Footer>}>
      <Title title="Lend between funds" />
      <Banner tone="accent" icon="information-circle-outline">
        Use this when one event's money is used for another event or need. The amount stays owed until you record a repayment.
      </Banner>
      <SelectField label="Take money from" value={from} onChange={setFrom} options={options} />
      <SelectField label="Give it to" value={to} onChange={setTo} options={options.filter((o) => o.value !== from)} />
      <MoneyField label="Amount" value={amount} onChangeText={setAmount} />
      {fromFund && cents && cents > fromFund.balance_cents ? <Banner tone="warning">{fromFund.name} only has {formatMoney(fromFund.balance_cents)}.</Banner> : null}
      <TextField label="Reason" value={reason} onChangeText={setReason} placeholder="Down payment for venue" />
      <DateField label="Date" value={date} onChange={setDate} />
    </Screen>
  );
}
