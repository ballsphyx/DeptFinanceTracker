import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { getCollection, updateCollection } from '@/core/collections';
import { centsToInput, formatMoney, parseMoney } from '@/core/money';
import { getDb, run } from '@/state/store';
import { Banner, Button, Footer, Screen } from '@/ui/components';
import { DateField, MoneyField, TextField } from '@/ui/fields';
import { Title } from '@/ui/layout';

export default function EditCollection() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [initial] = useState(() => getCollection(getDb(), Number(id)).collection);
  const [amount, setAmount] = useState(centsToInput(initial.amount_cents));
  const [date, setDate] = useState(initial.received_at);
  const [note, setNote] = useState(initial.note);
  const [reason, setReason] = useState('');
  const cents = parseMoney(amount);
  const amountChanged = cents !== initial.amount_cents;
  const single = initial.source === 'direct' || initial.source === 'adviser';

  const save = () => {
    if (cents === null) return;
    const ok = run((db) => {
      updateCollection(db, initial.id, { receivedAt: date, amountCents: cents, note }, reason);
      return true;
    });
    if (ok) router.back();
  };

  return (
    <Screen footer={<Footer><Button label="Save changes" variant="primary" onPress={save} disabled={cents === null} /></Footer>}>
      <Title title="Edit collection" />
      {single ? (
        <Banner tone="neutral">A single payment always equals the event amount. To fix the amount, void it and record it again.</Banner>
      ) : (
        <MoneyField label="Amount received" value={amount} onChangeText={setAmount} hint={`Expected ${formatMoney(initial.expected_cents)}`} error={cents === null ? 'Enter a valid amount.' : undefined} />
      )}
      <DateField label="Date received" value={date} onChange={setDate} />
      <TextField label="Note" value={note} onChangeText={setNote} multiline placeholder="Optional" />
      {amountChanged ? <TextField label="Reason for changing the amount" value={reason} onChangeText={setReason} placeholder="Rep handed over the missing ₱100" /> : null}
    </Screen>
  );
}
