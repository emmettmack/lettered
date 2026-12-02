import { closed } from '@/lib/door';
import { router, Redirect } from 'expo-router';
import { View } from 'react-native';
import { PlacePicker } from '@/components/PlacePicker';
import { Back, Screen, Serif } from '@/components/ui';
import { useStore } from '@/lib/store';

// Change where you're based.
export default function HomePlace() {
  if (closed) return <Redirect href="/" />; // the door is shut: only sign-in, the application and Received are reachable
  const { home, setHome } = useStore();
  return (
    <Screen>
      <Back />
      <View style={{ paddingTop: 12, paddingBottom: 12 }}>
        <Serif style={{ fontSize: 34, lineHeight: 38 }}>Where are you based?</Serif>
      </View>
      <PlacePicker start={home} current={home.name} cta="Base me in" onDone={(p) => { setHome(p); router.back(); }} />
    </Screen>
  );
}
