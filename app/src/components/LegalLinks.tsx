import { Linking, Pressable, Text, View } from 'react-native';
import { SITE } from '@/lib/flags';
import { color, font } from '@/lib/theme';

// Privacy, terms and support. Apple wants these inside the app, on the paywall and in settings.
export function LegalLinks({ align = 'center' }: { align?: 'center' | 'flex-start' }) {
  const items: [string, string][] = [['Privacy', '/privacy/'], ['Terms', '/terms/'], ['Support', '/support/']];
  return (
    <View style={{ flexDirection: 'row', justifyContent: align, gap: 20 }}>
      {items.map(([label, path]) => (
        <Pressable key={label} accessibilityRole="link" hitSlop={8} onPress={() => Linking.openURL(SITE + path)}>
          <Text style={{ fontFamily: font.sans, fontSize: 13, color: color.ash, textDecorationLine: 'underline' }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}
