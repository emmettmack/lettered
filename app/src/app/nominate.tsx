import { router } from 'expo-router';
import { Share, View } from 'react-native';
import { Button, Sans, Screen, Serif, TextLink } from '@/components/ui';
import { SITE } from '@/lib/flags';
import { useStore } from '@/lib/store';

// Last stop before membership. Optional.
export default function Nominate() {
  const { vouchesLeft } = useStore();
  const share = async () => {
    try { await Share.share({ message: `A private room for athletes. ${SITE}` }); } catch { /* cancelled */ }
    router.replace('/accepted');
  };
  return (
    <Screen>
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <Serif style={{ fontSize: 44, lineHeight: 48 }}>Know someone who belongs here?</Serif>
        <Sans muted style={{ marginTop: 18 }}>
          Send them the link. If they apply and name you, the committee reads theirs first. You have {vouchesLeft} {vouchesLeft === 1 ? 'vouch' : 'vouches'}.
        </Sans>
      </View>
      <Button title="Send the link" onPress={share} />
      <TextLink title="Later" onPress={() => router.replace('/accepted')} />
    </Screen>
  );
}
