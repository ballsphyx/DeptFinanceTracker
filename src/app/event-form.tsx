import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { createEvent, getEvent, updateEvent } from '@/core/events';
import { centsToInput, parseMoney } from '@/core/money';
import { getDb, run, useSemester } from '@/state/store';
import { Banner, Button, EmptyState, Footer, Screen } from '@/ui/components';
import { askText } from '@/ui/dialogs';
import { DateField, MoneyField, TextField } from '@/ui/fields';
import { Title } from '@/ui/layout';

export default function EventForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const { semester } = useSemester();
  const [initial] = useState(() => (id ? getEvent(getDb(), Number(id)) : null));
  const [name, setName] = useState(initial?.name ?? '');
  const [amount, setAmount] = useState(initial ? centsToInput(initial.amount_cents) : '');
  const [due, setDue] = useState(initial?.due_date ?? '');
  const [budget, setBudget] = useState(initial?.budget_cents != null ? centsToInput(initial.budget_cents) : '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [tried, setTried] = useState(false);

  if (!semester) return <EmptyState icon="school-outline" title="No semester yet" />;
  const amountCents = parseMoney(amount);
  const budgetCents = budget.trim() ? parseMoney(budget) : null;

  const save = async () => {
    setTried(true);
    if (!amountCents || (budget.trim() && budgetCents === null)) return;
    const input = { name, amountCents, dueDate: due || null, budgetCents, notes };
    let reason: string | undefined;
    if (initial && amountCents !== initial.amount_cents) {
      const r = await askText({
        title: 'Change the amount?',
        message: 'Students who already paid keep what they paid. Unpaid students will owe the new amount.',
        placeholder: 'Reason',
        confirmLabel: 'Change',
      });
      if (!r) return;
      reason = r;
    }
    const newId = run((db) => {
      if (initial) {
        updateEvent(db, initial.id, input, reason);
        return initial.id;
      }
      return createEvent(db, semester.id, input);
    });
    if (newId) {
      if (initial) router.back();
      else router.replace({ pathname: '/event/[id]', params: { id: newId } });
    }
  };

  return (
    <Screen footer={<Footer><Button label={initial ? 'Save changes' : 'Create event'} variant="primary" onPress={save} /></Footer>}>
      <Title title={initial ? 'Edit event' : 'New event'} />
      <TextField label="Event name" value={name} onChangeText={setName} placeholder="Sportsfest" autoCapitalize="words" error={tried && !name.trim() ? 'Enter a name.' : undefined} />
      <MoneyField label="Contribution per student" value={amount} onChangeText={setAmount} error={tried && !amountCents ? 'Enter an amount more than zero.' : undefined} hint="The same amount applies to every student." />
      <DateField label="Deadline (optional)" value={due} onChange={setDue} optional />
      <MoneyField label="Budget (optional)" value={budget} onChangeText={setBudget} placeholder="Planned spending" hint="Compared against what you actually spend from this event's fund." error={tried && budget.trim() && budgetCents === null ? 'Enter a valid amount.' : undefined} />
      <TextField label="Notes (optional)" value={notes} onChangeText={setNotes} multiline />
      {!initial ? <Banner tone="accent" icon="information-circle-outline">A fund is created for this event. Money collected goes into it and expenses for the event come out of it.</Banner> : null}
    </Screen>
  );
}
