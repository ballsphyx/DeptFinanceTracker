import { useEffect, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Pressable, View } from 'react-native';
import { Button, Text } from './components';
import { TextField } from './fields';
import { radius, space, useColors } from './theme';

/**
 * Imperative dialogs. Android's Alert can't take text input, so askText()
 * shows our own modal. Mount <DialogHost /> once at the root.
 */

interface TextRequest {
  title: string;
  message?: string;
  placeholder?: string;
  confirmLabel?: string;
  destructive?: boolean;
  initial?: string;
  required?: boolean;
  keyboard?: 'default' | 'decimal-pad';
  resolve: (v: string | null) => void;
}

let show: ((r: TextRequest) => void) | null = null;

export function askText(opts: Omit<TextRequest, 'resolve'>): Promise<string | null> {
  return new Promise((resolve) => {
    if (!show) return resolve(null);
    show({ required: true, ...opts, resolve });
  });
}

/** Ask for a reason before voiding or changing a money record. */
export function askReason(title: string, message?: string, confirmLabel = 'Void'): Promise<string | null> {
  return askText({ title, message, placeholder: 'Reason', confirmLabel, destructive: true });
}

export function confirm(title: string, message: string, confirmLabel = 'OK', destructive = false): Promise<boolean> {
  return new Promise((resolve) => {
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: confirmLabel, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });
}

export function DialogHost() {
  const c = useColors();
  const [req, setReq] = useState<TextRequest | null>(null);
  const [visible, setVisible] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    show = (r) => {
      setText(r.initial ?? '');
      setError(undefined);
      setReq(r);
      setVisible(true);
    };
    return () => {
      show = null;
    };
  }, []);

  // Keep the request's text on screen while the modal fades out.
  const close = (v: string | null) => {
    if (!visible) return;
    req?.resolve(v);
    setVisible(false);
  };

  const submit = () => {
    if (req?.required && !text.trim()) {
      setError('This is required.');
      return;
    }
    close(text.trim());
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={() => close(null)} statusBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <Pressable style={{ flex: 1, backgroundColor: c.overlay, justifyContent: 'center', padding: space.xl }} onPress={() => close(null)}>
          <Pressable style={{ backgroundColor: c.bg, borderRadius: radius.lg, padding: space.xl, gap: space.md }} onPress={() => undefined}>
            <Text variant="h3">{req?.title ?? ''}</Text>
            {req?.message ? <Text variant="small">{req.message}</Text> : null}
            <TextField
              value={text}
              onChangeText={(t) => {
                setText(t);
                setError(undefined);
              }}
              placeholder={req?.placeholder}
              error={error}
              autoFocus
              keyboardType={req?.keyboard}
            />
            <View style={{ flexDirection: 'row', gap: space.sm, justifyContent: 'flex-end' }}>
              <Button label="Cancel" variant="ghost" onPress={() => close(null)} compact />
              <Button label={req?.confirmLabel ?? 'OK'} variant={req?.destructive ? 'danger' : 'primary'} onPress={submit} compact />
            </View>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}
